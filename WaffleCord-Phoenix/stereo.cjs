"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const version = "2.0.101989";
const directory = path.join(__dirname, "dist", "phoenix-" + version);
const filename = "discord_media_core.dll";
const engine = path.join(directory, filename);
const original = "c824286d137b1337ef6012f5834d6629ceb762d4e3f1ffe3fdc4bdc910d559ef";
const firstBuild = "50e1b9db781ff0aa59f1a30639d83ab2b34b4c9b8c4b80c2c2e20a88bb14fb56";
const secondBuild = "62465d0a69bf626b89943af2cfe0788c9feb2cf1fb68ccfa2d3218716ec9a430";
const modified = "f77f6fdcb9f8d71839d1406a7f8e081977be294e0b91b6899c43e242adfac32a";
const thirdBuild = "fb61dfe1369eaad0f19e97fc500dccf53f25544d7f1e1c87e7c2b9fbe9e4f83e";
const files = {
  "Discord.exe": "12419bc30b7ed74ed5d02dbbf6da0a9ae6df7266c8d2153a9c93f461b2737085",
  "discord_media.exe": "334a9ec1fd1c466939c56903b41a8bc4cc6d0f7a437cb121688fbea2b329c764",
  [filename]: modified,
};
const hash = (b) => createHash("sha256").update(b).digest("hex");
function verify(directoryPath = directory, expected = files) {
  for (const [file, digest] of Object.entries(expected)) {
    const location = path.join(directoryPath, file);
    if (hash(fs.readFileSync(location)) !== digest)
      throw Error("Unexpected Phoenix " + version + " file: " + location);
  }
}
// SetCodecs copies 96 bytes into a private stack record before the logger,
// codec cache and Opus factory read it. Equivalent SSE moves save eight bytes
// for setting only stereo_send at record + 0x58. Keep stack and block size fixed.
const offset = 0xb45e21;
const before = Buffer.from(
  "f3410f6f4008f3410f6f4818f3410f6f5028f3410f6f5838660f7f9df0080000660f7f95e0080000660f7f8dd0080000660f7f85c0080000",
  "hex",
);
const after = Buffer.from(
  "410f104008410f104818410f105028410f1058380f299df00800000f2995e00800000f298dd00800000f2985c0080000c685180900000190",
  "hex",
);
// On successful capture analysis, retain the submitted interleaved stereo
// buffer. Phoenix normally writes processed speech back over this buffer.
// Keep its activity data and the downstream gate. Mono still uses the original
// processing path. All offsets here are file offsets for this one pinned build.
function preserveStereo(result) {
  const start = 0x12b9138,
    end = 0x12b91f4;
  const compactLoads = Buffer.from(
    "488db424ac010000f20f1036f30f107e0c448b4e14f2440f1046180fb64e280fb65629440fb656380fb65e39440fb65e3a440fb6463b0f10463c0f298424300100008b464c89842440010000",
    "hex",
  );
  const keepAnalysis = result.subarray(0x12b91c9, end);
  const originalFallback = result.subarray(0x12b91ad, 0x12b91c9);
  // Check the channel count saved at frame entry. For stereo, return the
  // same capture status structure via the existing success epilogue.
  const stereoReturn = Buffer.from("4883bc248000000002750d488b842488000000e94d210000", "hex");
  const capture = Buffer.concat([compactLoads, keepAnalysis, stereoReturn, originalFallback]);
  if (capture.length > end - start) throw Error("Capture block too large");
  result.fill(0x90, start, end);
  capture.copy(result, start);

  // The Opus initializer holds its validated input count in r14d. Use it for
  // force_channels as well, so automatic bandwidth changes retain stereo
  // and one-channel encoders continue to produce mono.
  const opus = 0x2ec1e04;
  if (result.subarray(opus, opus + 7).toString("hex") !== "c7437c18fcffff")
    throw Error("Unexpected Opus defaults");
  Buffer.from("4489737c0f1f00", "hex").copy(result, opus);
}
// The device bridge and the processing chain share a 48 kHz capture format.
// Its initial copy and the value sent to the pipeline both default to one
// channel. Keep the adjacent render format and sample rates intact.
function configureInput(result) {
  for (const [offset, expected] of [
    [0x8e1f27, "66c783e44900000100"],
    [0x8e204e, "66c783642e00000100"],
  ]) {
    if (result.subarray(offset, offset + 9).toString("hex") !== expected)
      throw Error("Unexpected Phoenix capture format");
    result.writeUInt16LE(2, offset + 7);
  }
}
// The speech processor receives planar scratch audio. Feed its two planes
// the higher-energy channel for each 10 ms block, without mixing the outgoing
// interleaved PCM or changing any activity, mute or push-to-talk decisions.
function stereoActivity(result) {
  const entry = 0x12b9012,
    start = 0x12ba48e,
    end = 0x12ba522;
  if (
    result.subarray(entry, entry + 8).toString("hex") !== "488bbc24e0000000" ||
    hash(result.subarray(start, end)) !==
      "2e0dcbd57bcdeceb85ace8b2298e85fd0d4f373bfa35a11ab3d3983d83564e55"
  )
    throw Error("Unexpected Phoenix analysis layout");
  // In this same function, use packed SSE2 clamp/truncate/convert on the
  // four rounded mono samples. The original store and tail loop stay intact.
  const packed = Buffer.from("440f5fdd440f5ddef3450f5bd3450f5bd2", "hex");
  const select = Buffer.from(
    [
      // Require two input channels and two active analysis planes.
      "4883bc24800000000275614c8b44247849837860027555",
      // Check the rate index, then require room for two planes of 160, 320 or 480 floats.
      "410fb6485883f902774bffc169c9a00000008d040949394010723a",
      // RSI and RDI point to the left and right planes. Sum squares independently.
      "498b7008488d3c8e0f57c00f57c933c0",
      "f30f101486f30f101c87f30f59d2f30f59dbf30f58c2f30f58cbffc03bc172e0",
      // Copy the stronger plane over the other, then restore the displaced RDI load.
      "0f2ec173034887fef3a5488bbc24e0000000",
    ].join(""),
    "hex",
  );
  function jump(at, target) {
    result[at] = 0xe9;
    result.writeInt32LE(target - at - 5, at + 1);
  }
  const analysis = start + packed.length + 5;
  if (analysis + select.length + 5 > end) throw Error("Detector block too large");
  result.fill(0x90, start, end);
  packed.copy(result, start);
  jump(start + packed.length, end);
  select.copy(result, analysis);
  jump(analysis + select.length, entry + 8);
  result.fill(0x90, entry, entry + 8);
  jump(entry, analysis);
}
function stereoCopy(input) {
  const result = Buffer.from(input);
  const digest = hash(result);
  if (digest === original) {
    if (
      before.length !== after.length ||
      !before.equals(input.subarray(offset, offset + before.length))
    )
      throw Error("Unexpected SetCodecs layout");
    after.copy(result, offset);
  }
  if (hash(result) === firstBuild) preserveStereo(result);
  if (hash(result) === secondBuild) configureInput(result);
  if (hash(result) !== thirdBuild) throw Error("Unsupported Phoenix " + version + " media engine");
  stereoActivity(result);
  if (hash(result) !== modified) throw Error("Unexpected stereo output");
  return result;
}
function install() {
  const input = fs.readFileSync(engine);
  if (hash(input) !== modified) {
    const bytes = stereoCopy(input);
    const dest = engine + "." + process.pid + ".stereo";
    fs.writeFileSync(dest, bytes, { flag: "wx" });
    if (hash(fs.readFileSync(dest)) !== modified) throw Error("Verification failed");
    fs.renameSync(dest, engine);
  }
  verify();
  console.log("Phoenix stereo verified", version, modified);
}
if (require.main === module) install();
module.exports = { stereoCopy, version, directory, engine, original, modified, hash, verify };
