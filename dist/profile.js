"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.schema = void 0;
exports.convert = convert;
exports.profile = profile;
exports.loadProfile = loadProfile;
exports.decode = decode;
const zod_1 = require("zod");
const node_fs_1 = require("node:fs");
const ascii_mm_v1_json_1 = __importDefault(require("./profiles/ascii-mm-v1.json"));
const unit = zod_1.z.enum([
    "mm",
    "µm",
    "in",
    "g",
    "kg",
    "°C",
    "°F",
    "Pa",
    "bar",
    "psi",
]);
const units = {
    mm: ["length", 1, 0],
    µm: ["length", 0.001, 0],
    in: ["length", 25.4, 0],
    g: ["mass", 1, 0],
    kg: ["mass", 1000, 0],
    "°C": ["temperature", 1, 0],
    "°F": ["temperature", 5 / 9, 32],
    Pa: ["pressure", 1, 0],
    bar: ["pressure", 100000, 0],
    psi: ["pressure", 6894.757293168, 0],
};
function convert(value, from, to) {
    const [a, x, b] = units[from], [c, y, d] = units[to];
    if (a !== c)
        throw Error("Incompatible units");
    return from === to ? value : ((value - b) * x) / y + d;
}
const name = zod_1.z.string().min(1);
const field = {
    channel: name,
    unit,
    scale: zod_1.z.number().default(1),
    offset: zod_1.z.number().default(0),
};
const size = zod_1.z.int().min(1).max(65536);
exports.schema = zod_1.z
    .strictObject({
    schemaVersion: zod_1.z.literal(1),
    id: name,
    name,
    verification: zod_1.z.enum(["fixture-only", "capture-tested", "hardware-tested"]),
    transports: zod_1.z
        .array(zod_1.z.enum(["serial", "tcp", "keyboard", "virtual", "hid"]))
        .min(1),
    frame: zod_1.z.discriminatedUnion("kind", [
        zod_1.z.strictObject({
            kind: zod_1.z.literal("delimiter"),
            encoding: zod_1.z.literal("ascii"),
            delimiter: name.max(16).regex(/^[\x00-\x7f]+$/),
            maxBytes: size.default(4096),
        }),
        zod_1.z.strictObject({ kind: zod_1.z.literal("fixed"), bytes: size }),
    ]),
    decoder: zod_1.z.discriminatedUnion("kind", [
        zod_1.z.strictObject({
            ...field,
            kind: zod_1.z.literal("decimal"),
            suffix: zod_1.z.string(),
            decimalSeparator: zod_1.z.enum([".", ","]),
            sign: zod_1.z.enum(["optional", "required"]),
        }),
        zod_1.z.strictObject({ kind: zod_1.z.literal("identifier"), channel: name }),
        zod_1.z.strictObject({
            kind: zod_1.z.literal("fields"),
            separator: name,
            fields: zod_1.z.array(zod_1.z.strictObject(field)).min(1),
        }),
        zod_1.z.strictObject({
            kind: zod_1.z.literal("json"),
            fields: zod_1.z.array(zod_1.z.strictObject({ ...field, key: name })).min(1),
        }),
        zod_1.z.strictObject({
            kind: zod_1.z.literal("binary"),
            checksum: zod_1.z.enum(["sum8", "none"]),
            fields: zod_1.z
                .array(zod_1.z.strictObject({
                ...field,
                start: zod_1.z.int().nonnegative(),
                length: zod_1.z.int().min(1).max(6),
                signed: zod_1.z.boolean(),
                endian: zod_1.z.enum(["LE", "BE"]),
            }))
                .min(1),
        }),
    ]),
})
    .superRefine(({ frame, decoder }, ctx) => {
    if (decoder.kind === "binary"
        ? frame.kind !== "fixed" ||
            decoder.fields.some((f) => f.start + f.length >
                frame.bytes - Number(decoder.checksum === "sum8"))
        : frame.kind === "fixed")
        ctx.addIssue({ code: "custom", message: "Invalid frame layout" });
});
function profile(input) {
    return exports.schema.parse(input === "ascii-mm-v1" ? ascii_mm_v1_json_1.default : input);
}
function loadProfile(path) {
    return profile(JSON.parse((0, node_fs_1.readFileSync)(path, "utf8")));
}
function decode(data, d, target) {
    const text = data.toString("latin1");
    if (d.kind !== "binary" && !/^[ -~]+$/.test(text))
        throw Error("INVALID_FRAME");
    if (d.kind === "identifier")
        return [{ channel: d.channel, text }];
    function number(f, sourceText, separator = ".") {
        if (typeof sourceText !== "string" ||
            !(separator === "." ? /^[+-]?\d+(\.\d+)?$/ : /^[+-]?\d+(,\d+)?$/).test(sourceText))
            throw Error("INVALID_FRAME");
        const unit = target ?? f.unit;
        const value = convert(Number(sourceText.replace(",", ".")) * f.scale + f.offset, f.unit, unit);
        if (!Number.isFinite(value))
            throw Error("INVALID_FRAME");
        return { channel: f.channel, value, unit, sourceText, sourceUnit: f.unit };
    }
    switch (d.kind) {
        case "decimal":
            if (!text.endsWith(d.suffix) ||
                (d.sign === "required" && !/^[+-]/.test(text)))
                throw Error("INVALID_FRAME");
            return [
                number(d, text.slice(0, text.length - d.suffix.length), d.decimalSeparator),
            ];
        case "fields": {
            const parts = text.split(d.separator);
            if (parts.length !== d.fields.length)
                throw Error("INVALID_FRAME");
            return d.fields.map((f, i) => number(f, parts[i]));
        }
        case "json": {
            const obj = JSON.parse(text);
            return d.fields.map((f) => number(f, obj[f.key]));
        }
        case "binary":
            if (d.checksum === "sum8" &&
                (data.subarray(0, -1).reduce((a, b) => a + b, 0) & 255) !== data.at(-1))
                throw Error("CHECKSUM_FAILED");
            return d.fields.map((f) => number(f, String(data[f.signed
                ? f.endian === "LE"
                    ? "readIntLE"
                    : "readIntBE"
                : f.endian === "LE"
                    ? "readUIntLE"
                    : "readUIntBE"](f.start, f.length))));
    }
}
