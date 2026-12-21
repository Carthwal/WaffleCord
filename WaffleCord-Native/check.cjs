const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const name = process.argv[2] || "WaffleCord";
if (name !== "WaffleCord" && !/^wc-\d+\.\d+\.\d+-[a-f0-9]{12}$/.test(name))
  throw Error("Invalid test build");
const root = path.join(__dirname, "dist", name);
const job = name === "WaffleCord" ? "work" : path.join("work", name);
const run = require("node:crypto").randomUUID();
const cp = spawn(path.join(root, "WaffleCord.exe"), ["--waffle-check"], {
  cwd: root,
  env: { ...process.env, WAFFLE_TEST_ID: run, WAFFLE_CHECK_ROOT: path.resolve(job, "smoke") },
  windowsHide: true,
  stdio: ["ignore", "pipe", "pipe"],
});
const log = fs.createWriteStream(path.join(job, "smoke.log"));
cp.stdout.pipe(log, { end: false });
cp.stderr.pipe(log, { end: false });
const timeout = setTimeout(() => cp.kill(), 48000);
cp.once("exit", (code) => {
  clearTimeout(timeout);
  const report = JSON.parse(fs.readFileSync(path.join(job, "smoke/result.json"), "utf8"));
  console.log(report);
  const assert = require("node:assert/strict");
  assert.equal(report.run, run);
  assert.equal(report.error, undefined);
  assert.equal(report.vencord, true);
  assert.ok(report.panel && report.desktop && report.bridge && report.voice);
  assert.ok(report.local?.stream && report.local.functions.length === 5);
  assert.equal(report.mono, 1);
  assert.equal(report.stats?.encoderChannels, 2);
  assert.equal(report.stats.measured.target, 512);
  assert.equal(report.stats.measured.sampleRate, 48000);
  assert.equal(report.stats.measured.kbps, 0);
  assert.equal(report.stats.error, null);
  process.exitCode = code ?? 1;
});
