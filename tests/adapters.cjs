const { SerialPortMock } = require("serialport");
const { IndustrialDevice, DeviceManager } = require("../dist");
const { once, EventEmitter } = require("node:events");
const assert = require("node:assert/strict");
const { test } = require("node:test");
const profile = "ascii-mm-v1";
test("T08 serial mock, busy peer and keyboard", async () => {
  const path = "MOCK0";
  SerialPortMock.binding.createPort(path);
  let port;
  class Mock extends SerialPortMock {
    constructor(options) {
      super(options);
      port = this;
    }
  }
  require.cache[require.resolve("serialport")].exports = { SerialPort: Mock };
  const connection = { kind: "serial", path, baudRate: 9600 };
  const busy = new IndustrialDevice({ id: "owner", profile, connection });
  await busy.connect();
  const m = new DeviceManager();
  m.add({ id: "busy", profile, connection });
  m.add({ id: "key", profile, connection: { kind: "keyboard" } });
  SerialPortMock.binding.createPort("MOCK1");
  m.add({
    id: "serial",
    profile,
    connection: { ...connection, path: "MOCK1" },
  });
  try {
    const result = await m.connectAll();
    assert.equal(result.busy.status, "rejected");
    assert.equal(result.key.status, "fulfilled");
    assert.equal(result.serial.status, "fulfilled");
    const values = [];
    m.on("measurement", (r) => values.push(r.value));
    const end = new Promise((resolve) =>
      m.on("measurement", (r) => {
        if (r.sequence === 2) resolve();
      }),
    );
    for (const chunk of ["+025.", "460 mm\r", "\n-000.020 mm\r\n"])
      port.port.emitData(Buffer.from(chunk));
    await end;
    assert.deepEqual(values, [25.46, -0.02]);
  } finally {
    await m.disconnectAll();
    await busy.disconnect();
  }
});
test("T11 simulated HID reports", async () => {
  let handle;
  class HID extends EventEmitter {
    constructor() {
      super();
      handle = this;
    }
    close() {
      this.removeAllListeners();
    }
  }
  const id = require.resolve("node-hid");
  require.cache[id] = { exports: { HID } };
  const field = {
    channel: "length",
    unit: "mm",
    start: 0,
    length: 2,
    endian: "LE",
    signed: true,
  };
  const d = new IndustrialDevice({
    id: "hid",
    connection: { kind: "hid", path: "fake" },
    profile: {
      id: "sample",
      schemaVersion: 1,
      name: "test",
      verification: "fixture-only",
      transports: ["hid"],
      frame: { kind: "fixed", bytes: 3 },
      decoder: { kind: "binary", fields: [field], checksum: "sum8" },
    },
  });
  const seen = [];
  d.on("measurement", (r) => seen.push(r.value));
  await d.connect();
  for (const bytes of [[1], [1, 0, 2], [255, 255, 254]])
    handle.emit("data", Buffer.from(bytes));
  assert.deepEqual(seen, [-1]);
  assert.equal(d.getStatus().invalid, 2);
  await d.disconnect();
});
