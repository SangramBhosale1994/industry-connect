import { z } from "zod";
import { readFileSync } from "node:fs";
import ascii from "./profiles/ascii-mm-v1.json";
const unit = z.enum([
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
export type Unit = z.infer<typeof unit>;
const units: Record<Unit, [string, number, number]> = {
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
export function convert(value: number, from: Unit, to: Unit) {
  const [a, x, b] = units[from],
    [c, y, d] = units[to];
  if (a !== c) throw Error("Incompatible units");
  return from === to ? value : ((value - b) * x) / y + d;
}
const name = z.string().min(1);
const field = {
  channel: name,
  unit,
  scale: z.number().default(1),
  offset: z.number().default(0),
};
const size = z.int().min(1).max(65536);
export const schema = z
  .strictObject({
    schemaVersion: z.literal(1),
    id: name,
    name,
    verification: z.enum(["fixture-only", "capture-tested", "hardware-tested"]),
    transports: z
      .array(z.enum(["serial", "tcp", "keyboard", "virtual", "hid"]))
      .min(1),
    frame: z.discriminatedUnion("kind", [
      z.strictObject({
        kind: z.literal("delimiter"),
        encoding: z.literal("ascii"),
        delimiter: name.max(16).regex(/^[\x00-\x7f]+$/),
        maxBytes: size.default(4096),
      }),
      z.strictObject({ kind: z.literal("fixed"), bytes: size }),
    ]),
    decoder: z.discriminatedUnion("kind", [
      z.strictObject({
        ...field,
        kind: z.literal("decimal"),
        suffix: z.string(),
        decimalSeparator: z.enum([".", ","]),
        sign: z.enum(["optional", "required"]),
      }),
      z.strictObject({ kind: z.literal("identifier"), channel: name }),
      z.strictObject({
        kind: z.literal("fields"),
        separator: name,
        fields: z.array(z.strictObject(field)).min(1),
      }),
      z.strictObject({
        kind: z.literal("json"),
        fields: z.array(z.strictObject({ ...field, key: name })).min(1),
      }),
      z.strictObject({
        kind: z.literal("binary"),
        checksum: z.enum(["sum8", "none"]),
        fields: z
          .array(
            z.strictObject({
              ...field,
              start: z.int().nonnegative(),
              length: z.int().min(1).max(6),
              signed: z.boolean(),
              endian: z.enum(["LE", "BE"]),
            }),
          )
          .min(1),
      }),
    ]),
  })
  .superRefine(({ frame, decoder }, ctx) => {
    if (
      decoder.kind === "binary"
        ? frame.kind !== "fixed" ||
          decoder.fields.some(
            (f) =>
              f.start + f.length >
              frame.bytes - Number(decoder.checksum === "sum8"),
          )
        : frame.kind === "fixed"
    )
      ctx.addIssue({ code: "custom", message: "Invalid frame layout" });
  });
export type Profile = z.input<typeof schema>;
export function profile(input: unknown) {
  return schema.parse(input === "ascii-mm-v1" ? ascii : input);
}
export function loadProfile(path: string) {
  return profile(JSON.parse(readFileSync(path, "utf8")));
}
export function decode(
  data: Buffer,
  d: z.output<typeof schema>["decoder"],
  target?: Unit,
) {
  const text = data.toString("latin1");
  if (d.kind !== "binary" && !/^[ -~]+$/.test(text))
    throw Error("INVALID_FRAME");
  if (d.kind === "identifier") return [{ channel: d.channel, text }];
  function number(
    f: { channel: string; unit: Unit; scale: number; offset: number },
    sourceText: string,
    separator = ".",
  ) {
    if (
      typeof sourceText !== "string" ||
      !(separator === "." ? /^[+-]?\d+(\.\d+)?$/ : /^[+-]?\d+(,\d+)?$/).test(
        sourceText,
      )
    )
      throw Error("INVALID_FRAME");
    const unit = target ?? f.unit;
    const value = convert(
      Number(sourceText.replace(",", ".")) * f.scale + f.offset,
      f.unit,
      unit,
    );
    if (!Number.isFinite(value)) throw Error("INVALID_FRAME");
    return { channel: f.channel, value, unit, sourceText, sourceUnit: f.unit };
  }
  switch (d.kind) {
    case "decimal":
      if (
        !text.endsWith(d.suffix) ||
        (d.sign === "required" && !/^[+-]/.test(text))
      )
        throw Error("INVALID_FRAME");
      return [
        number(
          d,
          text.slice(0, text.length - d.suffix.length),
          d.decimalSeparator,
        ),
      ];
    case "fields": {
      const parts = text.split(d.separator);
      if (parts.length !== d.fields.length) throw Error("INVALID_FRAME");
      return d.fields.map((f, i) => number(f, parts[i]));
    }
    case "json": {
      const obj = JSON.parse(text);
      return d.fields.map((f) => number(f, obj[f.key]));
    }
    case "binary":
      if (
        d.checksum === "sum8" &&
        (data.subarray(0, -1).reduce((a, b) => a + b, 0) & 255) !== data.at(-1)
      )
        throw Error("CHECKSUM_FAILED");
      return d.fields.map((f) =>
        number(
          f,
          String(
            data[
              f.signed
                ? f.endian === "LE"
                  ? "readIntLE"
                  : "readIntBE"
                : f.endian === "LE"
                  ? "readUIntLE"
                  : "readUIntBE"
            ](f.start, f.length),
          ),
        ),
      );
  }
}
