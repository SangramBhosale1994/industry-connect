import { z } from "zod";
declare const unit: z.ZodEnum<{
    Pa: "Pa";
    bar: "bar";
    g: "g";
    in: "in";
    kg: "kg";
    mm: "mm";
    psi: "psi";
    "\u00B0C": "°C";
    "\u00B0F": "°F";
    µm: "µm";
}>;
export type Unit = z.infer<typeof unit>;
export declare function convert(value: number, from: Unit, to: Unit): number;
export declare const schema: z.ZodObject<{
    schemaVersion: z.ZodLiteral<1>;
    id: z.ZodString;
    name: z.ZodString;
    verification: z.ZodEnum<{
        "capture-tested": "capture-tested";
        "fixture-only": "fixture-only";
        "hardware-tested": "hardware-tested";
    }>;
    transports: z.ZodArray<z.ZodEnum<{
        hid: "hid";
        keyboard: "keyboard";
        serial: "serial";
        tcp: "tcp";
        virtual: "virtual";
    }>>;
    frame: z.ZodDiscriminatedUnion<[z.ZodObject<{
        kind: z.ZodLiteral<"delimiter">;
        encoding: z.ZodLiteral<"ascii">;
        delimiter: z.ZodString;
        maxBytes: z.ZodDefault<z.ZodInt>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"fixed">;
        bytes: z.ZodInt;
    }, z.core.$strict>], "kind">;
    decoder: z.ZodDiscriminatedUnion<[z.ZodObject<{
        channel: z.ZodString;
        unit: z.ZodEnum<{
            Pa: "Pa";
            bar: "bar";
            g: "g";
            in: "in";
            kg: "kg";
            mm: "mm";
            psi: "psi";
            "\u00B0C": "°C";
            "\u00B0F": "°F";
            µm: "µm";
        }>;
        scale: z.ZodDefault<z.ZodNumber>;
        offset: z.ZodDefault<z.ZodNumber>;
        kind: z.ZodLiteral<"decimal">;
        suffix: z.ZodString;
        decimalSeparator: z.ZodEnum<{
            ",": ",";
            ".": ".";
        }>;
        sign: z.ZodEnum<{
            optional: "optional";
            required: "required";
        }>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"identifier">;
        channel: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"fields">;
        separator: z.ZodString;
        fields: z.ZodArray<z.ZodObject<{
            channel: z.ZodString;
            unit: z.ZodEnum<{
                Pa: "Pa";
                bar: "bar";
                g: "g";
                in: "in";
                kg: "kg";
                mm: "mm";
                psi: "psi";
                "\u00B0C": "°C";
                "\u00B0F": "°F";
                µm: "µm";
            }>;
            scale: z.ZodDefault<z.ZodNumber>;
            offset: z.ZodDefault<z.ZodNumber>;
        }, z.core.$strict>>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"json">;
        fields: z.ZodArray<z.ZodObject<{
            channel: z.ZodString;
            unit: z.ZodEnum<{
                Pa: "Pa";
                bar: "bar";
                g: "g";
                in: "in";
                kg: "kg";
                mm: "mm";
                psi: "psi";
                "\u00B0C": "°C";
                "\u00B0F": "°F";
                µm: "µm";
            }>;
            scale: z.ZodDefault<z.ZodNumber>;
            offset: z.ZodDefault<z.ZodNumber>;
            key: z.ZodString;
        }, z.core.$strict>>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"binary">;
        checksum: z.ZodEnum<{
            none: "none";
            sum8: "sum8";
        }>;
        fields: z.ZodArray<z.ZodObject<{
            channel: z.ZodString;
            unit: z.ZodEnum<{
                Pa: "Pa";
                bar: "bar";
                g: "g";
                in: "in";
                kg: "kg";
                mm: "mm";
                psi: "psi";
                "\u00B0C": "°C";
                "\u00B0F": "°F";
                µm: "µm";
            }>;
            scale: z.ZodDefault<z.ZodNumber>;
            offset: z.ZodDefault<z.ZodNumber>;
            start: z.ZodInt;
            length: z.ZodInt;
            signed: z.ZodBoolean;
            endian: z.ZodEnum<{
                BE: "BE";
                LE: "LE";
            }>;
        }, z.core.$strict>>;
    }, z.core.$strict>], "kind">;
}, z.core.$strict>;
export type Profile = z.input<typeof schema>;
export declare function profile(input: unknown): {
    schemaVersion: 1;
    id: string;
    name: string;
    verification: "capture-tested" | "fixture-only" | "hardware-tested";
    transports: ("hid" | "keyboard" | "serial" | "tcp" | "virtual")[];
    frame: {
        kind: "delimiter";
        encoding: "ascii";
        delimiter: string;
        maxBytes: number;
    } | {
        kind: "fixed";
        bytes: number;
    };
    decoder: {
        channel: string;
        unit: "Pa" | "bar" | "g" | "in" | "kg" | "mm" | "psi" | "°C" | "°F" | "µm";
        scale: number;
        offset: number;
        kind: "decimal";
        suffix: string;
        decimalSeparator: "," | ".";
        sign: "optional" | "required";
    } | {
        kind: "identifier";
        channel: string;
    } | {
        kind: "fields";
        separator: string;
        fields: {
            channel: string;
            unit: "Pa" | "bar" | "g" | "in" | "kg" | "mm" | "psi" | "°C" | "°F" | "µm";
            scale: number;
            offset: number;
        }[];
    } | {
        kind: "json";
        fields: {
            channel: string;
            unit: "Pa" | "bar" | "g" | "in" | "kg" | "mm" | "psi" | "°C" | "°F" | "µm";
            scale: number;
            offset: number;
            key: string;
        }[];
    } | {
        kind: "binary";
        checksum: "none" | "sum8";
        fields: {
            channel: string;
            unit: "Pa" | "bar" | "g" | "in" | "kg" | "mm" | "psi" | "°C" | "°F" | "µm";
            scale: number;
            offset: number;
            start: number;
            length: number;
            signed: boolean;
            endian: "BE" | "LE";
        }[];
    };
};
export declare function loadProfile(path: string): {
    schemaVersion: 1;
    id: string;
    name: string;
    verification: "capture-tested" | "fixture-only" | "hardware-tested";
    transports: ("hid" | "keyboard" | "serial" | "tcp" | "virtual")[];
    frame: {
        kind: "delimiter";
        encoding: "ascii";
        delimiter: string;
        maxBytes: number;
    } | {
        kind: "fixed";
        bytes: number;
    };
    decoder: {
        channel: string;
        unit: "Pa" | "bar" | "g" | "in" | "kg" | "mm" | "psi" | "°C" | "°F" | "µm";
        scale: number;
        offset: number;
        kind: "decimal";
        suffix: string;
        decimalSeparator: "," | ".";
        sign: "optional" | "required";
    } | {
        kind: "identifier";
        channel: string;
    } | {
        kind: "fields";
        separator: string;
        fields: {
            channel: string;
            unit: "Pa" | "bar" | "g" | "in" | "kg" | "mm" | "psi" | "°C" | "°F" | "µm";
            scale: number;
            offset: number;
        }[];
    } | {
        kind: "json";
        fields: {
            channel: string;
            unit: "Pa" | "bar" | "g" | "in" | "kg" | "mm" | "psi" | "°C" | "°F" | "µm";
            scale: number;
            offset: number;
            key: string;
        }[];
    } | {
        kind: "binary";
        checksum: "none" | "sum8";
        fields: {
            channel: string;
            unit: "Pa" | "bar" | "g" | "in" | "kg" | "mm" | "psi" | "°C" | "°F" | "µm";
            scale: number;
            offset: number;
            start: number;
            length: number;
            signed: boolean;
            endian: "BE" | "LE";
        }[];
    };
};
export declare function decode(data: Buffer, d: z.output<typeof schema>["decoder"], target?: Unit): {
    channel: string;
    text: string;
}[] | {
    channel: string;
    value: number;
    unit: "Pa" | "bar" | "g" | "in" | "kg" | "mm" | "psi" | "°C" | "°F" | "µm";
    sourceText: string;
    sourceUnit: "Pa" | "bar" | "g" | "in" | "kg" | "mm" | "psi" | "°C" | "°F" | "µm";
}[];
export {};
