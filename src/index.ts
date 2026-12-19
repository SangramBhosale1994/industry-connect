import { EventEmitter } from "node:events";
import { randomUUID } from "node:crypto";
import { Socket } from "node:net";
import { z } from "zod";
import { framer } from "./frame.js";
import {
  profile,
  decode,
  convert,
  type Profile,
  type Unit,
} from "./profile.js";
export { loadProfile, convert, type Profile, type Unit } from "./profile.js";
const name = z.string().min(1);
const ms = z.int().min(0).max(2147483647);
const connection = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("virtual"),
    chunks: z.array(z.union([z.string(), z.instanceof(Buffer)])),
    intervalMs: ms.default(0),
    delays: z.array(ms).optional(),
    replay: z.boolean().optional(),
  }),
  z.strictObject({ kind: z.literal("keyboard") }),
  z.strictObject({
    kind: z.literal("tcp"),
    host: name,
    port: z.int().min(1).max(65535),
  }),
  z.strictObject({ kind: z.literal("hid"), path: name }),
  z.strictObject({
    kind: z.literal("serial"),
    path: name,
    baudRate: z.int().positive(),
    dataBits: z.union([z.literal(7), z.literal(8)]).default(8),
    stopBits: z.union([z.literal(1), z.literal(2)]).default(1),
    parity: z.enum(["none", "even", "odd"]).default("none"),
    flowControl: z.enum(["none", "rtscts", "xonxoff"]).default("none"),
  }),
]);
export type Config = {
  id: string;
  profile: string | Profile;
  connection: z.input<typeof connection>;
  unit?: Unit;
  raw?: boolean;
  retries?: number;
  openTimeoutMs?: number;
};
type State =
  | "idle"
  | "opening"
  | "connected"
  | "retrying"
  | "closing"
  | "closed"
  | "failed";
type Meta = {
  deviceId: string;
  profileId: string;
  connection: Config["connection"]["kind"];
  sessionId: string;
  frameId: string;
  sequence: number;
  timestamp: string;
  simulated: boolean;
  origin: string;
  channel: string;
};
export type Measurement = Meta & {
  value: number;
  sourceText: string;
  unit: Unit;
  sourceUnit: Unit;
};
type Problem = Error & {
  deviceId: string;
  code: string;
  timestamp: string;
  operation: string;
  recoverable: boolean;
};
type Source = { deviceId: string };
type Events = {
  measurement: [Measurement];
  identifier: [Meta & { text: string }];
  invalidData: [Problem];
  diagnostic: [Problem];
  error: [Problem];
  connected: [Source];
  disconnected: [Source];
  statusChanged: [Source & { previous: State; next: State }];
  reconnecting: [Source & { attempt: number; delay: number }];
  timeout: [Source & { operation: string }];
  rawData: [Source & { data: Buffer; timestamp: string }];
};
function hid() {
  return require("node-hid") as typeof import("node-hid");
}
function serial() {
  return require("serialport") as typeof import("serialport");
}
export async function scan({
  kinds = ["serial", "hid"],
}: { kinds?: ("serial" | "hid")[] } = {}) {
  const devices: Record<string, unknown>[] = [],
    warnings: string[] = [];
  for (const kind of kinds)
    try {
      const rows =
        kind === "serial"
          ? await serial().SerialPort.list()
          : await hid().devicesAsync();
      devices.push(...rows.map((row) => ({ ...row, kind })));
    } catch {
      warnings.push(
        kind +
          " unavailable. Check driver permissions and install " +
          (kind === "hid" ? "node-hid" : "serialport"),
      );
    }
  return { devices, warnings };
}
export class IndustrialDevice extends EventEmitter<Events> {
  readonly id: string;
  private readonly c;
  private readonly p;
  private state: State = "idle";
  private session = "";
  private seq = 0;
  private generation = 0;
  private attempt = 0;
  private timer?: NodeJS.Timeout;
  private stable?: NodeJS.Timeout;
  private done = Promise.withResolvers<void>();
  private opening?: Promise<void>;
  private closing?: Promise<void>;
  private cancel?: () => void;
  private closePort?: () => Promise<void>;
  private lastError?: Problem;
  private invalid = 0;
  private readonly retries;
  private readonly timeout;
  private readonly target;
  private readonly raw;
  constructor(config: Config) {
    super();
    this.id = name.parse(config.id);
    this.c = connection.parse(config.connection);
    this.p = profile(config.profile);
    if (
      !this.p.transports.includes(this.c.kind) ||
      (this.c.kind === "hid" && this.p.frame.kind !== "fixed") ||
      (this.c.kind === "keyboard" && this.p.frame.kind === "fixed")
    )
      throw Error("UNSUPPORTED_TRANSPORT");
    this.target = config.unit;
    const d = this.p.decoder;
    if (config.unit)
      for (const f of "fields" in d ? d.fields : "unit" in d ? [d] : [])
        convert(0, f.unit, config.unit);
    this.retries = z
      .int()
      .min(0)
      .max(5)
      .parse(config.retries ?? (this.c.kind === "tcp" ? 5 : 0));
    this.timeout = ms.positive().parse(config.openTimeoutMs ?? 5000);
    this.raw = config.raw === true;
  }
  get endpoint() {
    const c = this.c;
    return "path" in c
      ? c.kind +
          ":" +
          (process.platform === "win32" ? c.path.toLowerCase() : c.path)
      : c.kind === "tcp"
        ? c.host.toLowerCase() + ":" + c.port
        : undefined;
  }
  private get source() {
    return { deviceId: this.id };
  }
  private transition(next: State) {
    const previous = this.state;
    this.state = next;
    this.emit("statusChanged", { ...this.source, previous, next });
  }
  getStatus() {
    return {
      ...this.source,
      state: this.state,
      sessionId: this.session,
      invalid: this.invalid,
      lastError: this.lastError,
    };
  }
  isConnected() {
    return this.state === "connected";
  }
  finished() {
    return this.done.promise;
  }
  private problem(
    code: string,
    operation: string,
    recoverable: boolean,
    cause?: unknown,
  ) {
    return Object.assign(new Error(code, { cause }), this.source, {
      code,
      operation,
      recoverable,
      timestamp: new Date().toISOString(),
    });
  }
  private record(data: Buffer | undefined, timestamp: string) {
    if (!this.isConnected()) return;
    const frame = this.p.frame;
    let rows;
    try {
      if (!data || (frame.kind === "delimiter" && data.length > frame.maxBytes))
        throw Error("FRAME_OVERFLOW");
      if (frame.kind === "fixed" && data.length !== frame.bytes)
        throw Error("INVALID_FRAME");
      rows = decode(data, this.p.decoder, this.target);
    } catch (e) {
      this.invalid++;
      const code =
        e instanceof Error &&
        ["FRAME_OVERFLOW", "CHECKSUM_FAILED"].includes(e.message)
          ? e.message
          : "INVALID_FRAME";
      this.emit("invalidData", this.problem(code, "decode", true));
      return;
    }
    const c = this.c,
      frameId = randomUUID();
    for (const row of rows) {
      if (!this.isConnected()) break;
      const meta = {
        ...this.source,
        frameId,
        sessionId: this.session,
        sequence: ++this.seq,
        timestamp,
        profileId: this.p.id,
        connection: c.kind,
        simulated: c.kind === "virtual",
        origin: c.kind === "virtual" && c.replay ? "replay" : c.kind,
      };
      if ("text" in row) this.emit("identifier", { ...meta, ...row });
      else this.emit("measurement", { ...meta, ...row });
    }
  }
  submitText(text: string) {
    if (this.c.kind !== "keyboard" || !this.isConnected())
      throw Error("Keyboard disconnected");
    this.record(Buffer.from(text), new Date().toISOString());
  }
  connect(): Promise<void> {
    if (this.closing) return this.closing.then(() => this.connect());
    if (this.opening) return this.opening;
    if (this.isConnected()) return Promise.resolve();
    if (this.state === "retrying")
      return Promise.reject(Error("Retry pending"));
    this.done = Promise.withResolvers<void>();
    this.done.promise.catch(() => {});
    this.attempt = 0;
    this.opening = Promise.resolve()
      .then(() => this.open(this.generation))
      .finally(() => {
        this.opening = undefined;
      });
    this.transition("opening");
    return this.opening;
  }
  private async open(token: number) {
    if (this.state === "closing" || this.state === "closed")
      throw Error("Cancelled");
    const c = this.c;
    let timestamp = "";
    const push = framer(this.p.frame, (data) => this.record(data, timestamp));
    const receive = (data: Buffer) => {
      if (token !== this.generation || !this.isConnected()) return;
      timestamp = new Date().toISOString();
      if (this.raw)
        this.emit("rawData", {
          ...this.source,
          data: Buffer.from(data),
          timestamp,
        });
      if (c.kind === "hid") this.record(data, timestamp);
      else push(data);
    };
    const ready = Promise.withResolvers<void>();
    this.cancel = () => ready.reject(Error("Cancelled"));
    const lost = (err?: unknown) => {
      if (token !== this.generation) return;
      if (this.isConnected()) void this.loss(err);
      else ready.reject(err ?? Error("Closed"));
    };
    this.timer = setTimeout(() => {
      ready.reject(Error("OPEN_TIMEOUT"));
      this.emit("timeout", { ...this.source, operation: "open" });
    }, this.timeout);
    try {
      if (c.kind === "tcp") {
        const s = new Socket();
        this.closePort = async () => {
          s.destroy();
        };
        s.on("error", lost)
          .on("close", () => lost())
          .on("data", receive);
        s.connect(c.port, c.host, () => ready.resolve());
      } else if (c.kind === "serial") {
        const { path, baudRate, parity, dataBits, stopBits, flowControl } = c;
        const port = new (serial().SerialPort)({
          path,
          baudRate,
          parity,
          dataBits,
          stopBits,
          autoOpen: false,
          rtscts: flowControl === "rtscts",
          xon: flowControl === "xonxoff",
          xoff: flowControl === "xonxoff",
        });
        this.closePort = () =>
          new Promise<void>((resolve) => {
            if (port.isOpen) port.close(() => resolve());
            else resolve();
          });
        port
          .on("error", lost)
          .on("close", () => lost())
          .on("data", receive);
        port.open((err) => {
          if (err) lost(err);
          else if (token !== this.generation) port.close();
          else ready.resolve();
        });
      } else if (c.kind === "hid") {
        const h = new (hid().HID)(c.path);
        this.closePort = async () => h.close();
        h.on("error", lost).on("data", receive);
        ready.resolve();
      } else ready.resolve();
      await ready.promise;
      if (token !== this.generation) throw Error("Cancelled");
    } catch (e) {
      if (token !== this.generation) throw e;
      if (this.state === "retrying") {
        await this.loss(e);
        return;
      }
      const problem = this.problem(this.code(e), "open", false, e);
      await this.release();
      if (this.closing) throw problem;
      this.lastError = problem;
      this.done.reject(problem);
      this.transition("failed");
      throw problem;
    }
    clearTimeout(this.timer);
    this.cancel = undefined;
    this.session = randomUUID();
    this.seq = 0;
    this.transition("connected");
    if (token !== this.generation) return;
    this.emit("connected", this.source);
    if (token !== this.generation) return;
    if (this.attempt)
      this.stable = setTimeout(() => {
        this.attempt = 0;
      }, 30000);
    if (c.kind === "virtual") {
      let i = 0;
      const next = () => {
        if (token !== this.generation) return;
        if (i === c.chunks.length) {
          void this.disconnect();
          return;
        }
        this.timer = setTimeout(() => {
          receive(Buffer.from(c.chunks[i++]));
          next();
        }, c.delays?.[i] ?? c.intervalMs);
      };
      next();
    }
  }
  private code(e: unknown) {
    const message = String(e);
    return /OPEN_TIMEOUT/.test(message)
      ? "OPEN_TIMEOUT"
      : /EACCES|EPERM|Access denied/i.test(message)
        ? "ACCESS_DENIED"
        : /busy|lock/i.test(message)
          ? "ENDPOINT_BUSY"
          : /Cannot find module|bindings file/.test(message)
            ? "ADAPTER_UNAVAILABLE"
            : "CONNECTION_LOST";
  }
  private async release() {
    this.generation++;
    clearTimeout(this.timer);
    clearTimeout(this.stable);
    this.cancel?.();
    this.cancel = undefined;
    const close = this.closePort;
    this.closePort = undefined;
    await close?.();
  }
  private async loss(e: unknown) {
    const connected = this.isConnected();
    const code = this.code(e);
    const retry =
      this.attempt < this.retries &&
      !["ACCESS_DENIED", "ADAPTER_UNAVAILABLE"].includes(code);
    const problem = (this.lastError = this.problem(code, "receive", retry, e));
    const cleanup = this.release(),
      token = this.generation;
    this.transition(retry ? "retrying" : "failed");
    if (connected) this.emit("disconnected", this.source);
    if (!retry) this.done.reject(problem);
    this.emit(this.listenerCount("error") ? "error" : "diagnostic", problem);
    await cleanup;
    if (retry && token === this.generation) {
      const delay = 1000 * 2 ** this.attempt++;
      this.timer = setTimeout(() => void this.open(token), delay);
      this.emit("reconnecting", {
        ...this.source,
        attempt: this.attempt,
        delay,
      });
    }
  }
  disconnect(): Promise<void> {
    if (this.closing) return this.closing;
    if (this.state === "closed") return Promise.resolve();
    const connected = this.isConnected();
    const cleanup = this.release();
    this.closing = cleanup
      .then(() => {
        this.done.resolve();
        this.transition("closed");
        if (connected) this.emit("disconnected", this.source);
      })
      .finally(() => {
        this.closing = undefined;
      });
    this.transition("closing");
    return this.closing;
  }
  async reconnect() {
    await this.disconnect();
    await this.connect();
  }
}
export class DeviceManager extends EventEmitter<
  Events & { deviceAdded: [Source]; deviceRemoved: [Source] }
> {
  private devices = new Map<string, IndustrialDevice>();
  private detach = new Map<string, () => void>();
  add(config: Config) {
    const device = new IndustrialDevice(config),
      id = device.id;
    if (
      this.devices.has(id) ||
      (device.endpoint &&
        [...this.devices.values()].some((d) => d.endpoint === device.endpoint))
    )
      throw Error("ENDPOINT_BUSY");
    this.devices.set(id, device);
    const off: (() => void)[] = [];
    for (const key of [
      "measurement",
      "identifier",
      "diagnostic",
      "invalidData",
      "connected",
      "disconnected",
      "rawData",
      "statusChanged",
      "timeout",
      "reconnecting",
      "error",
    ] as const) {
      const forward = (value: any) => {
        (this as EventEmitter).emit(
          key === "error" && !this.listenerCount("error") ? "diagnostic" : key,
          value,
        );
      };
      device.on(key, forward);
      off.push(() => device.off(key, forward));
    }
    this.detach.set(id, () => off.forEach((fn) => fn()));
    this.emit("deviceAdded", { deviceId: id });
    return device;
  }
  get(id: string) {
    return this.devices.get(id);
  }
  list() {
    return [...this.devices.values()].map((d) => d.getStatus());
  }
  async connectAll() {
    const entries = [...this.devices];
    const results = await Promise.allSettled(
      entries.map(([, d]) => d.connect()),
    );
    return Object.fromEntries(entries.map(([id], i) => [id, results[i]]));
  }
  async disconnectAll() {
    await Promise.all([...this.devices.values()].map((d) => d.disconnect()));
  }
  async remove(id: string) {
    const d = this.get(id);
    if (!d) return;
    await d.disconnect();
    this.detach.get(id)?.();
    this.detach.delete(id);
    this.devices.delete(id);
    this.emit("deviceRemoved", { deviceId: id });
  }
}
