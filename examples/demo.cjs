const { IndustrialDevice } = require("industry-connect");
async function main() {
  const gauge = new IndustrialDevice({
    id: "station-01-length",
    profile: "ascii-mm-v1",
    connection: {
      kind: "virtual",
      chunks: ["+025.", "460 mm\r", "\n-000.020 mm\r\n"],
      intervalMs: 10,
    },
  });
  gauge.on("measurement", (reading) => console.log(reading));
  gauge.on("invalidData", (problem) => console.warn(problem.code));
  gauge.on("error", (problem) => console.error(problem.code));
  try {
    await gauge.connect();
    await gauge.finished();
  } finally {
    await gauge.disconnect();
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
