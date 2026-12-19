# Profiles and field trials

Start with [the bundled profile](../src/profiles/ascii-mm-v1.json). Use loadProfile(path) to validate local JSON. Set a distinct id and supply the returned object as profile. Unknown keys and schema versions fail validation.

Delimited profiles accept printable ASCII. The default maximum payload is 4096 bytes, with a hard limit of 65536. The example requires a literal space before mm and CRLF after it. Bare decimals need a separate profile. Overlong records discard through the next delimiter. Fixed frames have no synchronization marker. Stop and reopen if alignment becomes uncertain.

Decoder options

- decimal accepts a sign, digits and an optional fractional part. Set suffix, decimalSeparator, sign, channel, unit, scale and offset.
- identifier requires channel and preserves text.
- fields uses separator and an ordered fields array. Each field specifies channel and unit, with optional scale and offset.
- json maps each field with key. Supply numeric values as strings to preserve precision.
- binary uses a fixed frame with bytes. Fields add zero-based start, length (1–6), signed and endian (LE or BE). checksum is none or sum8, where the final byte equals the sum of preceding bytes modulo 256.

The device unit option converts all channels to one compatible unit after scaling and offset. Supported groups are mm/µm/in, g/kg, °C/°F and Pa/bar/psi.

## CLI

Run only on a selected instrument after verifying the settings. Use a local account with access to the port. If busy, close other terminals and check for another acquisition process. Install node-hid if required and check OS permissions.

```sh
industry-connect scan --json
industry-connect simulate --count 5 --seed 42 --invalid
industry-connect monitor --port COM3 --baud 9600 --profile ascii-mm-v1
industry-connect record --port COM3 --baud 9600 --output sample.jsonl
industry-connect test --input sample.jsonl
industry-connect replay --input sample.jsonl --speed 2 --json
```

Use Ctrl+C to stop. Record stores one session with version 1, elapsedMs, deviceId and Base64 data per line. The limit is 16 MiB. Existing files require --force. Use speed 0 for immediate playback. Keep raw captures private. Inspect decoded bytes in hex for sign, suffix and terminator before changing the profile. Never upload production captures.

## Hardware validation pending

Record model, receiver, firmware, adapter, OS, Node version, commit and settings. Compare 30 transmissions with the display including zero, signs and repeated values. Repeat after unplugging and confirming identity. Record counts, losses, duplicates and unexpected frames. Check a second device stays connected. Do not claim calibration from these tests.

## Preview limitations

No automatic hardware identity check, explicit reconnect boundaries in recordings, custom decoder registry, instrument timestamps or fixed-stream resynchronization. Simulation generates decimal mm examples. Replay accepts a single logical source per file. Test checks for rejected frames and missing readings but cannot detect every truncated tail. Native hardware behavior, CLI capture on physical ports and replay timing accuracy remain unverified.
