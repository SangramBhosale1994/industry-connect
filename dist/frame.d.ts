import type { Profile } from "./profile.js";
export declare function framer(frame: Profile["frame"], emit: (data?: Buffer) => void): (chunk: Buffer) => void;
