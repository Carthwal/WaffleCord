"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { setTimeout: delay } = require("node:timers/promises");

const files = ["discord_voice/index.js", "discord_voice/discord_voice.node"];
const originals = [
  "1fcc8d88ee817a56d47ef5f0965bad4b93bdb1dc0fb37fa8a76053a851c51fc4",
  "7bd964fc979c89e3b3029029a8f2efdab4041d4d4792819cad71967997d270b9",
];
const digest = file => createHash("sha256").update(fs.readFileSync(file)).digest("hex");

function checkWrapper(dir) {
  const native = require.resolve(path.join(dir, files[1]));
  const js = require.resolve(path.join(dir, files[0]));
  class VoiceConnection {
    setTransportOptions(options) { return options; }
    getFilteredStats(filter, cb) { cb(filter); }
  }
  require.cache[native] = { loaded: true, exports: { VoiceConnection, initialize() {} } };
  global.features = { declareSupported() {} };
  global.window = { DiscordNative: { fileManager: { getAndCreateLogDirectorySync: () => dir } } };
  const voice = require(js);
  const open = (opts) => voice.createVoiceConnectionWithOptions("1", opts, () => {});
  const input = Object.freeze({
    audioEncoder: Object.freeze({ name: "OpUs", channels: 1, params: Object.freeze({ stereo: "0", useinbandfec: "1" }) }),
    videoEncoder: { type: 34 }, encodingVoiceBitRate: 96000, selfMute: true,
  });
  const c = open({});
  assert.deepEqual(c.setTransportOptions(input), {
    ...input, audioEncoder: { name: "OpUs", channels: 2, params: { stereo: "1", useinbandfec: "1" } },
  });
  assert.deepEqual(c.setTransportOptions({ audioEncoder: { name: "opus" } }),
    { audioEncoder: { name: "opus", channels: 2, params: { stereo: "1" } } });
  for (const options of [{ audioEncoder: { name: "other" } }, { videoEncoder: {} }, { selfMute: true }])
    assert.equal(c.setTransportOptions(options), options);
  const own = voice.createOwnStreamConnectionWithOptions("1", {}, () => {});
  for (const stream of [open({ context: "stream" }), open({ streamUserId: "2" }), own])
    assert.equal(stream.setTransportOptions(input), input);
  own.getStats(mask => assert.equal(mask, 0xffff));
  c.setRtcLogMarker("test");
  console.log("PASS: Opus override, option preservation, stream and non-Opus passthrough.");
}

async function checkNative(dir) {
  const logs = path.join(dir, "logs");
  fs.mkdirSync(logs);
  global.window = { DiscordNative: {
    isRenderer: true,
    settings: { getSync: (_, fallback) => fallback },
    features: { declareSupported() {} },
    processUtils: { getMainArgvSync: () => [] },
    fileManager: {
      getModuleDataPathSync: () => path.join(dir, "data"),
      getAndCreateLogDirectorySync: () => logs,
    },
  } };
  const voice = require(path.join(dir, files[0]));
  const c = voice.createVoiceConnectionWithOptions("1", {
    address: "127.0.0.1", port: 59998, ssrc: 1234, audioSsrc: 1234,
    videoSsrcs: [], rtxSsrcs: [], modes: [], experiments: [],
    selfMute: true, selfDeaf: true, selfVideo: false,
  }, () => {});
  try {
    c.setSelfMute(true);
    c.setTransportOptions({
      audioEncoder: { name: "opus", type: 120, freq: 48000, pacsize: 960, channels: 1, rate: 64000, params: { stereo: "0" } },
      encodingVoiceBitRate: 64000,
    });
    await delay(6500);
    const result = await new Promise(resolve => c.getStats(resolve));
    const audio = (typeof result === "string" ? JSON.parse(result) : result).outbound.audio;
    assert.equal(audio.currentSampleRate, 48000);
    assert.equal(audio.ssrc, 1234);
    const latest = fs.readFileSync(path.join(logs, "discord-webrtc_0"), "utf8").split("\n")
      .findLast(line => line.includes("AudioSendStream::ConfigureStream:") && line.includes("ssrc: 1234,"));
    assert.match(latest, /format: \{name: opus, clockrate_hz: 48000, num_channels: 2, parameters: \{[^}]*\bstereo: 1\b/);
    console.log("PASS: native muted loopback, stats, 48 kHz Opus, two channels, stereo enabled.");
  } finally {
    c.destroy();
  }
}

function verify(tmp) {
  const host = path.join(process.env.LOCALAPPDATA, "Discord", "app-1.0.9275");
  const source = path.join(host, "modules", "discord_voice-1");
  for (const [i, name] of files.entries())
    assert.equal(digest(path.join(source, name)), originals[i], `Expected original Legacy 1.0.9275 ${name}`);
  const build = path.join(__dirname, "build.cjs");
  let stage = __dirname;
  if (fs.existsSync(build)) {
    stage = path.join(tmp, "stage");
    execFileSync(process.execPath, [build, stage], { stdio: "inherit", timeout: 15000 });
  }
  const tar = path.join(process.env.SystemRoot, "System32", "tar.exe");
  const archive = path.join(tmp, "patch.zip");
  const run = args => execFileSync(tar, args, { cwd: stage, encoding: "utf8", timeout: 30000 });
  run(["-a", "-cf", archive, ...files]);
  assert.deepEqual(run(["-tf", archive]).trim().split(/\r?\n/), files);
  const copy = path.join(tmp, "copy");
  fs.cpSync(path.join(source, "discord_voice"), path.join(copy, "discord_voice"), { recursive: true });
  run(["-xf", archive, "-C", copy]);
  for (const name of files) assert.equal(digest(path.join(copy, name)), digest(path.join(stage, name)));
  console.log("PASS: stock file hashes and two-file ZIP round trip.");
  checkWrapper(copy);
  // Discord ships FFmpeg beside its executable. Standalone Node needs it on the DLL search path.
  fs.copyFileSync(path.join(host, "ffmpeg.dll"), path.join(copy, "discord_voice", "ffmpeg.dll"));
  execFileSync(process.execPath, [__filename, "--native", copy], { cwd: copy, stdio: "inherit", timeout: 25000 });
  const out = path.join(__dirname, "dist", "WaffleCord-Legacy-Stereo-Patch-1.0.1.zip");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.copyFileSync(archive, out);
  console.log(out, "\nSHA-256:", digest(out));
}

if (process.argv[2] === "--native") {
  checkNative(process.argv[3]).then(() => process.exit(0), error => {
    console.error(error);
    process.exit(1);
  });
} else {
  const tmp = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "legacy-stereo-"));
  try {
    verify(tmp);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
  }
}
