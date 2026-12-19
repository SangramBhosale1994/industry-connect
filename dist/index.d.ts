import { EventEmitter } from "node:events";
import { z } from "zod";
import { type Profile, type Unit } from "./profile.js";
export { loadProfile, convert, type Profile, type Unit } from "./profile.js";
declare const connection: z.ZodDiscriminatedUnion<[z.ZodObject<{
    kind: z.ZodLiteral<"virtual">;
    chunks: z.ZodArray<z.ZodUnion<readonly [z.ZodString, z.ZodInstanceOf<Buffer<ArrayBufferLike>>]>>;
    intervalMs: z.ZodDefault<z.ZodInt>;
    delays: z.ZodOptional<z.ZodArray<z.ZodInt>>;
    replay: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>, z.ZodObject<{
    kind: z.ZodLiteral<"keyboard">;
}, z.core.$strict>, z.ZodObject<{
    kind: z.ZodLiteral<"tcp">;
    host: z.ZodString;
    port: z.ZodInt;
}, z.core.$strict>, z.ZodObject<{
    kind: z.ZodLiteral<"hid">;
    path: z.ZodString;
}, z.core.$strict>, z.ZodObject<{
    kind: z.ZodLiteral<"serial">;
    path: z.ZodString;
    baudRate: z.ZodInt;
    dataBits: z.ZodDefault<z.ZodUnion<readonly [z.ZodLiteral<7>, z.ZodLiteral<8>]>>;
    stopBits: z.ZodDefault<z.ZodUnion<readonly [z.ZodLiteral<1>, z.ZodLiteral<2>]>>;
    parity: z.ZodDefault<z.ZodEnum<{
        even: "even";
        none: "none";
        odd: "odd";
    }>>;
    flowControl: z.ZodDefault<z.ZodEnum<{
        none: "none";
        rtscts: "rtscts";
        xonxoff: "xonxoff";
    }>>;
}, z.core.$strict>], "kind">;
export type Config = {
    id: string;
    profile: string | Profile;
    connection: z.input<typeof connection>;
    unit?: Unit;
    raw?: boolean;
    retries?: number;
    openTimeoutMs?: number;
};
type State = "idle" | "opening" | "connected" | "retrying" | "closing" | "closed" | "failed";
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
type Source = {
    deviceId: string;
};
type Events = {
    measurement: [Measurement];
    identifier: [Meta & {
        text: string;
    }];
    invalidData: [Problem];
    diagnostic: [Problem];
    error: [Problem];
    connected: [Source];
    disconnected: [Source];
    statusChanged: [Source & {
        previous: State;
        next: State;
    }];
    reconnecting: [Source & {
        attempt: number;
        delay: number;
    }];
    timeout: [Source & {
        operation: string;
    }];
    rawData: [Source & {
        data: Buffer;
        timestamp: string;
    }];
};
export declare function scan({ kinds, }?: {
    kinds?: ("serial" | "hid")[];
}): Promise<{
    devices: Record<string, unknown>[];
    warnings: string[];
}>;
export declare class IndustrialDevice extends EventEmitter<Events> {
    readonly id: string;
    private readonly c;
    private readonly p;
    private state;
    private session;
    private seq;
    private generation;
    private attempt;
    private timer?;
    private stable?;
    private done;
    private opening?;
    private closing?;
    private cancel?;
    private closePort?;
    private lastError?;
    private invalid;
    private readonly retries;
    private readonly timeout;
    private readonly target;
    private readonly raw;
    constructor(config: Config);
    get endpoint(): string | undefined;
    private get source();
    private transition;
    getStatus(): {
        deviceId: string;
        state: State;
        sessionId: string;
        invalid: number;
        lastError: Problem | undefined;
    };
    isConnected(): boolean;
    finished(): Promise<void>;
    private problem;
    private record;
    submitText(text: string): void;
    connect(): Promise<void>;
    private open;
    private code;
    private release;
    private loss;
    disconnect(): Promise<void>;
    reconnect(): Promise<void>;
}
export declare class DeviceManager extends EventEmitter<Events & {
    deviceAdded: [Source];
    deviceRemoved: [Source];
}> {
    private devices;
    private detach;
    add(config: Config): IndustrialDevice;
    get(id: string): IndustrialDevice | undefined;
    list(): {
        deviceId: string;
        state: State;
        sessionId: string;
        invalid: number;
        lastError: Problem | undefined;
    }[];
    connectAll(): Promise<{
        [k: string]: PromiseSettledResult<void>;
    }>;
    disconnectAll(): Promise<void>;
    remove(id: string): Promise<void>;
}
