"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { normalize, tune, sample } = require("./src/transport.cjs");
const { parseChannels } = require("./src/encoder.cjs");
const base = {
  audioEncoder: {
    type: 120,
    name: "opus",
    freq: 48000,
    channels: 1,
    pacsize: 960,
    rate: 64000,
    params: { useinbandfec: "1" },
  },
  encodingVoiceBitRate: 64000,
  videoEncoder: { type: 101, name: "H264" },
  selfMute: true,
};
const input = (bytesSent, ssrc = 123) =>
  JSON.stringify({
    outbound: {
      audio: {
        bytesSent,
        packetsSent: 4,
        targetMediaBitrate: 512000,
        currentSampleRate: 48000,
        codecName: "opus",
        ssrc,
      },
      video: { bytesSent: 9999999 },
    },
  });
test("stereo, rate, and Opus parameters without altering mute or video", () => {
  const next = tune(base, normalize());
  assert.equal(next.audioEncoder.channels, 2);
  assert.deepEqual(next.audioEncoder.params, {
    useinbandfec: "1",
    stereo: "1",
    maxaveragebitrate: "512000",
  });
  assert.equal(next.audioEncoder.rate, 512000);
  assert.equal(next.encodingVoiceBitRate, 512000);
  assert.equal(next.selfMute, true);
  assert.equal(next.videoEncoder, base.videoEncoder);
  assert.equal(base.audioEncoder.channels, 1);
  assert.equal(base.audioEncoder.params.stereo, undefined);
});
test("mono and rate-only updates stay independent", () => {
  const mono = tune(base, { channels: 1, rate: 0 });
  assert.equal(mono.audioEncoder.params.stereo, "0");
  assert.equal(mono.encodingVoiceBitRate, 64000);
  assert.deepEqual(tune({ encodingVoiceBitRate: 8000 }, { channels: 2, rate: 128 }), {
    encodingVoiceBitRate: 128000,
  });
  assert.equal(tune(base, { channels: 0, rate: 0 }), base);
  assert.deepEqual(tune({ selfMute: true }, normalize()), { selfMute: true });
});
test("voice stats use audio bytes over elapsed time, excluding video", () => {
  const first = sample(input(2500), null, 100);
  assert.equal(first.kbps, null);
  const second = sample(input(42500), first, 1350);
  assert.equal(second.kbps, 256);
  assert.equal(second.target, 512);
  assert.equal(second.channels, null);
  assert.equal(sample(input(42500), second, 2350).kbps, 0);
});
test("invalid, stale, or reset counters never invent traffic", () => {
  const first = sample(input(500), null, 100);
  assert.equal(sample(input(400), first, 1100).kbps, null);
  assert.equal(sample(input(4000, 456), first, 1100).kbps, null);
  assert.equal(sample(input(4000), first, 6100).kbps, null);
  assert.equal(sample({}, first, 900), null);
  assert.throws(() => sample("broken", first, 900), SyntaxError);
});
test("encoder monitor matches the latest Opus stereo flag for this SSRC", () => {
  const line = (ssrc, stereo) =>
    "AudioSendStream::ConfigureStream: {rtp: {ssrc: " +
    ssrc +
    ", format: {name: opus, clockrate_hz: 48000, num_channels: 2, parameters: {minplr: 0, stereo: " +
    stereo +
    "}}}";
  const logs = [line(10, 1), line(10, 0), line(11, 1)].join("\n");
  assert.equal(parseChannels(logs, 10), 1);
  assert.equal(parseChannels(logs, 11), 2);
  assert.equal(parseChannels(logs, 1), null);
});

const { release, newer, safeName, unpack } = require("./releases.cjs");
function feed() {
  const version = [1, 0, 9275];
  const prefix = "https://dl.discordapp.net/distro/app/stable/win/x64/" + version.join(".") + "/";
  const full = {
    host_version: version,
    package_sha256: "a".repeat(64),
    package_size: 1024,
    url: prefix + "full.distro",
  };
  const modules = {};
  for (const key of ["discord_voice", "discord_hook", "discord_utils", "discord_desktop_core"]) {
    modules[key] = { full: { ...full, module_version: 1, url: prefix + key + "/1/full.distro" } };
  }
  return { full, modules, required_modules: ["discord_voice"] };
}
test("desktop update versions compare numerically and reject downgrades", () => {
  const rel = release(feed());
  assert.equal(newer(rel, rel), false);
  assert.equal(newer(rel, { version: "1.0.999" }), true);
  assert.equal(newer(rel, { version: "1.0.10000" }), false);
  assert.throws(() => newer(rel, { ...rel, revisions: { discord_voice: 2 } }), /older module/);
});
test("a module-only change triggers an update, a CDN change does not", () => {
  const f = feed(),
    original = release(f);
  f.full.url = f.full.url.replace("dl.discordapp.net", "stable.dl2.discordapp.net");
  assert.equal(newer(release(f), original), false);
  f.modules.discord_voice.full.package_sha256 = "b".repeat(64);
  assert.equal(newer(release(f), original), true);
});
test("reject incomplete or redirected update packages", () => {
  const f = feed();
  f.full.url = f.full.url.replace("dl.discordapp.net", "dl.discordapp.net.invalid");
  assert.throws(() => release(f), /address/);
  const g = feed();
  delete g.modules.discord_voice;
  assert.throws(() => release(g), /Missing/);
  const h = feed();
  h.full.package_sha256 = "invalid";
  assert.throws(() => release(h), /Invalid/);
});
test("archive names stay in staging on Windows", () => {
  for (const name of [
    "../test",
    "C:/test",
    "files/../test",
    "CON.txt",
    "/a",
    "a\\b",
    "x:y",
    "a/./b",
    "x./y",
    "x /y",
  ])
    assert.equal(safeName(name), false, name);
  assert.ok(safeName("resources/bootstrap/manifest.json"));
});
test("corrupt or unsupported compressed archives fail closed", async () => {
  await assert.rejects(unpack(Buffer.from("not a package"), "work/unused"));
});
