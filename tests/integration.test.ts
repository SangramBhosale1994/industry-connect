import { test, expect, vi } from "vitest";
import { once } from "node:events";
import { createServer } from "node:net";
import { IndustrialDevice, DeviceManager, convert } from "../src/index";
import ascii from "../src/profiles/ascii-mm-v1.json";
const profile = "ascii-mm-v1";
const sample = "+025.460 mm\r\n-000.020 mm\r\n";
function config(chunks: string[], id = "station-01-length") {
  return {
    id,
    profile,
    connection: { kind: "virtual" as const, chunks, intervalMs: 0 },
  };
}
async function run(chunks: string[], intervalMs = 0) {
  const c = config(chunks);
  c.connection.intervalMs = intervalMs;
  const d = new IndustrialDevice(c),
    values: number[] = [],
    errors: string[] = [];
  d.on("measurement", (r) => {
    expect(r.sequence).toBe(values.length + 1);
    values.push(r.value);
  });
  d.on("invalidData", (p) => errors.push(p.code));
  try {
    await d.connect();
    await d.finished();
    await d.finished();
  } finally {
    await d.disconnect();
  }
  return { values, errors };
}
test("T01 demo", async () =>
  expect(await run(["+025.", "460 mm\r", "\n-000.020 mm\r\n"], 10)).toEqual({
    values: [25.46, -0.02],
    errors: [],
  }));
test("T02 all splits", async () => {
  for (let i = 0; i <= sample.length; i++)
    expect((await run([sample.slice(0, i), sample.slice(i)])).values).toEqual([
      25.46, -0.02,
    ]);
});
test("T03 repeats", async () =>
  expect((await run(["1 mm\r\n".repeat(2)])).values).toEqual([1, 1]));
test("T04 malformed", async () =>
  expect(
    await run(
      [
        "",
        "OL",
        "1 mm!",
        "1. mm",
        ".2 mm",
        "1e5 mm",
        "--1 mm",
        "NaN mm",
        "12",
      ].map((s) => s + "\r\n"),
    ),
  ).toEqual({ values: [], errors: Array(9).fill("INVALID_FRAME") }));
test("T05 recovery", async () =>
  expect(await run(["x".repeat(300) + "\r", "\n3 mm\r\n"])).toEqual({
    values: [3],
    errors: ["FRAME_OVERFLOW"],
  }));
test("T07 independent streams", async () => {
  const m = new DeviceManager(),
    seen = {};
  m.on("measurement", (r) => (seen[r.deviceId] = r.value));
  const a = m.add(config(["1", "2 mm\r\n"], "a")),
    b = m.add(config(["3", "4 mm\r\n"], "b"));
  await m.connectAll();
  await Promise.all([a.finished(), b.finished()]);
  expect(seen).toEqual({ a: 12, b: 34 });
  await m.remove("a");
  expect(a.listenerCount("measurement")).toBe(0);
});
test("T06 T17 TCP loss and fresh session", async () => {
  let count = 0;
  const server = createServer((s) => s.end(count++ ? "3 mm\r\n" : "12"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const d = new IndustrialDevice({
    profile,
    id: "tcp",
    connection: { kind: "tcp", host: "127.0.0.1", port: server.address().port },
    retries: 0,
  });
  const values = [],
    errors = [];
  d.on("measurement", (r) => values.push(r.value)).on("diagnostic", (p) =>
    errors.push(p.code),
  );
  try {
    for (let i = 0; i < 2; i++) {
      await d.connect();
      await expect(d.finished()).rejects.toMatchObject({
        code: "CONNECTION_LOST",
      });
    }
    expect(values).toEqual([3]);
    expect(errors).toHaveLength(2);
  } finally {
    await d.disconnect();
    server.close();
  }
});
test("T09 cancel retry", async () => {
  const server = createServer((s) => s.end());
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const d = new IndustrialDevice({
    profile,
    id: "tcp",
    connection: { kind: "tcp", host: "127.0.0.1", port: server.address().port },
  });
  const retry = new Promise((resolve) => d.once("reconnecting", resolve));
  vi.useFakeTimers();
  try {
    await d.connect();
    await retry;
    await d.disconnect();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
    server.close();
  }
});
test("T10 keyboard", async () => {
  const d = new IndustrialDevice({
    profile: {
      ...ascii,
      id: "scanner",
      decoder: { kind: "identifier", channel: "part" },
    },
    id: "k",
    connection: { kind: "keyboard" },
  });
  await d.connect();
  const result = once(d, "identifier");
  d.submitText("000123");
  expect((await result)[0].text).toBe("000123");
  await d.disconnect();
  expect((await run(["000123 mm\r\n"])).values).toEqual([123]);
});
test("T14 sessions", async () => {
  const d = new IndustrialDevice(config(["1 mm\r\n"]));
  const sessions = new Set();
  d.on("measurement", (r) => sessions.add(r.sessionId));
  for (let i = 0; i < 100; i++) {
    const p = d.connect();
    expect(d.connect()).toBe(p);
    await p;
    await d.finished();
    await d.disconnect();
  }
  expect(sessions.size).toBe(100);
  expect(d.listenerCount("measurement")).toBe(1);
});
test("T15 burst", async () =>
  expect((await run(["1 mm\r\n".repeat(10000)])).values).toHaveLength(10000));
test("T16 units", () => {
  expect(convert(25.4, "mm", "in")).toBe(1);
  expect(convert(1000, "µm", "mm")).toBe(1);
  expect(convert(0, "°C", "°F")).toBe(32);
  expect(() => new IndustrialDevice({ ...config([]), unit: "kg" })).toThrow();
  expect(
    () =>
      new IndustrialDevice({
        ...config([]),
        profile: { ...ascii, extra: true },
      }),
  ).toThrow();
});
