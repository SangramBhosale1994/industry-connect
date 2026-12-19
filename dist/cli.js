#!/usr/bin/env node
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const commander_1 = require("commander");
const node_fs_1 = require("node:fs");
const index_js_1 = require("./index.js");
const zod_1 = require("zod");
const cli = new commander_1.Command()
    .name("industry-connect")
    .exitOverride()
    .argument("<command>", "scan, simulate, monitor, test, record or replay")
    .option("--json")
    .option("--profile <idOrFile>", "profile", "ascii-mm-v1")
    .option("--count <n>", "readings", Number, 5)
    .option("--seed <n>", "seed", Number, 42)
    .option("--interval <ms>", "interval", Number, 10)
    .option("--split")
    .option("--invalid")
    .option("--port <path>")
    .option("--baud <n>", "baud", Number, 9600)
    .option("--input <file>")
    .option("--output <file>")
    .option("--force")
    .option("--speed <factor>", "0 for immediate", Number, 1);
const limit = 16 * 1024 * 1024;
async function main() {
    cli.parse();
    const [cmd] = cli.args, o = cli.opts();
    function print(value) {
        console.log(o.json ? JSON.stringify(value) : value);
    }
    if (cmd === "scan") {
        print(await (0, index_js_1.scan)());
        return;
    }
    let connection;
    const recording = cmd === "record";
    if (cmd === "simulate") {
        let seed = zod_1.z.int().parse(o.seed);
        const chunks = Array.from({ length: zod_1.z.int().min(1).max(100000).parse(o.count) }, (_, i) => {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            return o.invalid && i === 0
                ? "OL\r\n"
                : (((seed % 200001) - 100000) / 1000).toFixed(3) + " mm\r\n";
        });
        connection = {
            kind: "virtual",
            chunks: o.split ? chunks.flatMap((s) => [s.slice(0, -1), "\n"]) : chunks,
            intervalMs: o.interval,
        };
    }
    else if (cmd === "test" || cmd === "replay") {
        if (!o.input || (0, node_fs_1.statSync)(o.input).size > limit)
            throw Error("Expected --input up to 16 MiB");
        const speed = zod_1.z.number().nonnegative().parse(o.speed);
        let last = 0, id;
        const delays = [];
        const chunks = (0, node_fs_1.readFileSync)(o.input, "utf8")
            .trimEnd()
            .split(/\r?\n/)
            .map((line) => {
            const r = zod_1.z
                .strictObject({
                version: zod_1.z.literal(1),
                deviceId: zod_1.z.string().min(1),
                elapsedMs: zod_1.z.int().min(last),
                data: zod_1.z.base64().max(87384),
            })
                .parse(JSON.parse(line));
            id ??= r.deviceId;
            if (id !== r.deviceId)
                throw Error("Mixed device IDs");
            delays.push(cmd === "test" || !speed
                ? 0
                : Math.round((r.elapsedMs - last) / speed));
            last = r.elapsedMs;
            return Buffer.from(r.data, "base64");
        });
        connection = { kind: "virtual", chunks, delays, replay: true };
    }
    else if (cmd === "monitor" || recording) {
        if (!o.port || (recording && !o.output))
            throw Error("Specify --port and, for record, --output");
        connection = { kind: "serial", path: o.port, baudRate: o.baud };
    }
    else
        throw Error("Unknown command");
    const device = new index_js_1.IndustrialDevice({
        id: "local",
        profile: o.profile.endsWith(".json") ? (0, index_js_1.loadProfile)(o.profile) : o.profile,
        connection,
        raw: recording,
    });
    let received = 0;
    device.on("measurement", (r) => {
        received++;
        print(o.json ? r : r.channel + " " + r.value + " " + r.unit);
    });
    device.on("identifier", () => {
        received++;
        print({ identifier: "[redacted]" });
    });
    device.on("invalidData", (e) => {
        console.error(e.code);
        if (cmd === "test")
            process.exitCode = 1;
    });
    device.on("diagnostic", (e) => console.error(e.code));
    let fd, size = 0;
    const start = performance.now();
    if (recording) {
        fd = (0, node_fs_1.openSync)(o.output, o.force ? "w" : "wx", 0o600);
        device.on("rawData", ({ data, deviceId }) => {
            if (fd === undefined)
                return;
            try {
                const line = JSON.stringify({
                    version: 1,
                    elapsedMs: Math.floor(performance.now() - start),
                    deviceId,
                    data: data.toString("base64"),
                }) + "\n";
                if (data.length > 65536 || (size += line.length) > limit)
                    throw Error();
                (0, node_fs_1.writeSync)(fd, line);
            }
            catch {
                console.error("Recording limit or write failure");
                process.exitCode = 1;
                void device.disconnect();
            }
        });
    }
    process.once("SIGINT", () => void device.disconnect());
    try {
        await device.connect();
        await device.finished();
        if (cmd === "test" && received === 0)
            process.exitCode = 1;
    }
    catch (e) {
        process.exitCode = 1;
        throw e;
    }
    finally {
        await device.disconnect();
        if (fd !== undefined)
            (0, node_fs_1.closeSync)(fd);
    }
}
main().catch((error) => {
    if (error.code === "commander.helpDisplayed")
        return;
    console.error(error.message);
    process.exitCode ||= 2;
});
