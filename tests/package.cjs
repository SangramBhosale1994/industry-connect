const { execFileSync } = require("node:child_process");
const fs = require("node:fs"),
  path = require("node:path");
const cwd = fs.mkdtempSync(
  path.join(require("node:os").tmpdir(), "industry-connect-"),
);
function run(args, dir = cwd) {
  return execFileSync(process.execPath, args, { cwd: dir, encoding: "utf8" });
}
const npm = process.env.npm_execpath;
const archive = run(
  [npm, "pack", "--silent", "--pack-destination", cwd],
  process.cwd(),
)
  .trim()
  .split(/\r?\n/)
  .pop();
fs.writeFileSync(path.join(cwd, "package.json"), '{"private":true}');
run([
  npm,
  "install",
  "--omit=optional",
  "--no-audit",
  "--no-fund",
  "./" + archive,
  "@types/node@24",
]);
for (const code of [
  "const { IndustrialDevice }=require('industry-connect')",
  "import { IndustrialDevice } from 'industry-connect'",
]) {
  run([
    "-e",
    code +
      ";new IndustrialDevice({id:'test',profile:'ascii-mm-v1',connection:{kind:'keyboard'}})",
  ]);
}
fs.writeFileSync(
  path.join(cwd, "check.mts"),
  "import {IndustrialDevice} from 'industry-connect';new IndustrialDevice({id:'demo',profile:'ascii-mm-v1',connection:{kind:'keyboard'}}).on('measurement',r=>r.value.toFixed())",
);
run([
  path.resolve("node_modules/typescript/bin/tsc"),
  "--types",
  "node",
  "--noEmit",
  "--strict",
  "--module",
  "nodenext",
  "--target",
  "es2024",
  "check.mts",
]);
const cli = "node_modules/industry-connect/dist/cli.js";
const assert = require("node:assert/strict");
assert.equal(
  JSON.parse(run([cli, "simulate", "--count", "1", "--json"])).simulated,
  true,
);
fs.writeFileSync(
  path.join(cwd, "sample.jsonl"),
  JSON.stringify({
    version: 1,
    deviceId: "sample",
    elapsedMs: 0,
    data: Buffer.from("1 mm\r\n").toString("base64"),
  }),
);
for (const cmd of ["test", "replay", "replay"]) {
  const row = JSON.parse(run([cli, cmd, "--input", "sample.jsonl", "--json"]));
  assert.equal(row.origin, "replay");
  assert.equal(row.value, 1);
}
console.log(
  "Archive passed CommonJS, ESM, types, simulation and replay without optional packages",
);
