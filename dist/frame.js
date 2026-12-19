"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.framer = framer;
function framer(frame, emit) {
    const end = Buffer.from(frame.kind === "delimiter" ? frame.delimiter : "");
    const max = frame.kind === "fixed" ? frame.bytes : (frame.maxBytes ?? 4096);
    const buf = Buffer.alloc(max + end.length);
    let n = 0, drop = false;
    return (chunk) => {
        for (const b of chunk) {
            buf[n++] = b;
            if (end.length === 0
                ? n === max
                : n >= end.length && buf.subarray(n - end.length, n).equals(end)) {
                const data = drop ? null : Buffer.from(buf.subarray(0, n - end.length));
                n = 0;
                drop = false;
                if (data)
                    emit(data);
            }
            else if (n === buf.length) {
                buf.copy(buf, 0, n - end.length + 1, n);
                n = end.length - 1;
                if (!drop)
                    emit();
                drop = true;
            }
        }
    };
}
