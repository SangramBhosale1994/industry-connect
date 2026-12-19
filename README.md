# IndustryConnect.js

Receive measurements from industrial instruments in Node.js. A single pipeline handles fragmented input, validates complete records and preserves the original numeric text. No background service or database required.

**0.1.0 preview** · Maintained by [Sangram Bhosale](https://github.com/SangramBhosale1994) · MIT

## Try it without hardware

Use Node.js 24.14+ and npm. The GitHub checkout includes built files for direct installation. The package is unpublished on npm.

```sh
npm install github:SangramBhosale1994/industry-connect
npx industry-connect simulate --count 5 --seed 42 --split
```

Save this as demo.cjs and run `node demo.cjs`.

```js
const { IndustrialDevice } = require('industry-connect')
const gauge = new IndustrialDevice({
  id: 'station-01-length',
  profile: 'ascii-mm-v1',
  connection: {
    kind: 'virtual',
    chunks: ['+025.', '460 mm\r', '\n-000.020 mm\r\n'],
    intervalMs: 10
  }
})
gauge.on('measurement', r => console.log(r.sequence, r.value, r.unit))
gauge.on('invalidData', e => console.warn(e.code))
gauge.on('diagnostic', e => console.warn(e.code))

async function main() {
  try {
    await gauge.connect()
    await gauge.finished()
  } finally {
    await gauge.disconnect()
  }
}
main().catch(console.error)
```

Expected output

```text
1 25.46 mm
2 -0.02 mm
```

ESM users can use `import { IndustrialDevice, DeviceManager, scan, loadProfile } from 'industry-connect'`. TypeScript consumers should install @types/node and include node in compilerOptions.types.

## Choose a connection

| kind | Example options | Behavior |
| --- | --- | --- |
| virtual | chunks, intervalMs | Finite strings or buffers |
| serial | path, baudRate, dataBits, stopBits, parity, flowControl | Passive receive on a local port |
| tcp | host, port | Client with five automatic retries by default |
| keyboard | none | Call submitText(text) from a dedicated focused field without its terminator |
| hid | path | Optional node-hid and a fixed binary profile required |

Use `await scan({kinds:['serial']})` to enumerate descriptors and warnings. Check the interface and control lines against the manual before opening a port. Serial and HID default to zero retries because paths can be reassigned. Verify identity before reconnecting. A keyboard field cannot distinguish two physical scanners.

## Events and lifecycle

- measurement includes deviceId, sessionId, sequence, timestamp, frameId, channel, sourceText, sourceUnit, unit, value and simulated. identifier preserves a text string including leading zeros.
- invalidData reports rejected records. Set raw to true to receive rawData chunks. Treat recorded data as confidential.
- connected, disconnected, reconnecting, timeout and statusChanged report lifecycle changes. Handle rejected connect() and finished() promises. Async failures go to error if subscribed or diagnostic otherwise.
- Use getStatus(), isConnected(), reconnect() and disconnect(). Continuous sources need an explicit shutdown handler.
- Use one DeviceManager per station. Register configs with add(), subscribe once on the manager and inspect each connectAll() result by ID. list() returns snapshots. remove(id) and disconnectAll() await cleanup. Endpoint checks apply within one manager.

See [profiles, recording and hardware trials](docs/guide.md) and [development instructions](CONTRIBUTING.md).

## Compatibility

| OS | Evidence |
| --- | --- |
| Windows, Node 24.18 | Local automated tests |
| Linux and macOS | CI configured, results pending |

| Instrument | Evidence |
| --- | --- |
| Generic signed ASCII millimetre gauge | Synthetic fixtures and serial mock |
| Physical gauges, Insize receivers and scanners | No live verification yet |

This preview is for evaluation. Keep tolerance decisions, storage and authentication in the host application. No Modbus, polling, global keyboard hooks or guaranteed delivery.
