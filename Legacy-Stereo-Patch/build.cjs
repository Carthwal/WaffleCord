"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

const project = path.dirname(__dirname);
const output = process.argv[2];
if (!output || process.argv.length !== 3) throw Error("Pass a new output directory");

function verifiedInput(name, expected) {
  const bytes = fs.readFileSync(path.join(project, name));
  if (createHash("sha256").update(bytes).digest("hex") !== expected) {
    throw Error("Unexpected patch input: " + name);
  }
  return bytes;
}

const wrapper = verifiedInput(
  "(4th may fix) index.js",
  "6b9575a641ef9e62347786364bdcb679fb6d01e659b7a5d7f9cbde756cafc6a7",
);
const addon = verifiedInput(
  "(512) discord_voice.node",
  "e0dfcd5ef3ef0c2ac8042204be8758e109035c62dfe1ff1465c7697fbf7503e3",
);
const stereo = fs.readFileSync(path.join(__dirname, "stereo.cjs"), "utf8").replaceAll("\r\n", "\n");
// The pinned addon only exports filtered stats and lacks the optional RTC marker.
// Apply the compatibility changes to every connection, including the stream alias.
const compatible = wrapper.toString("utf8")
  .replace("instance.getStats(callback)", "instance.getFilteredStats(0xffff, callback)")
  .replace("instance.setRtcLogMarker(marker)", "instance.setRtcLogMarker?.(marker)");
fs.mkdirSync(output);
const files = path.join(output, "discord_voice");
fs.mkdirSync(files);
fs.writeFileSync(path.join(files, "index.js"), compatible + "\n" + stereo);
fs.writeFileSync(path.join(files, "discord_voice.node"), addon);
