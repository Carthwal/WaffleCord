"use strict";
const fs = require("node:fs");
const path = require("node:path");

function status(lines) {
  let current = {};
  for (const line of lines) {
    if (
      !/discord_media_core::direct|win_audio_device::record|win_audio_device::client|media_engine::ctl/.test(
        line,
      )
    )
      continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch (e) {
      // A running Phoenix instance may still be appending its final record.
      if (e instanceof SyntaxError && line === lines.at(-1)) continue;
      throw e;
    }
    const { message = "", target, fields = {}, timestamp } = entry;
    if (target === "discord_media_core::direct" && message.includes("engine started in the app")) {
      current = { started: timestamp };
    } else if (
      target === "media_engine::ctl" &&
      message.startsWith("capture chain:") &&
      fields.chain_channels
    ) {
      current.chain = Number(/Some\((\d+)\)/.exec(fields.chain_channels)?.[1]) || null;
      current.chainTime = timestamp;
    } else if (target === "win_audio_device::record") {
      if (message.includes("successfully opened device")) {
        current.device = message
          .split(" name: ")
          .at(1)
          ?.replace(/[\x00-\x1f\x7f-\x9f]/g, "")
          .slice(0, 100);
        current.channels = null;
        current.active = false;
      }
      if (message === "begin recording") current.active = true;
      if (message.startsWith("record_thread exited")) current.active = false;
    } else if (
      target === "win_audio_device::client" &&
      message.startsWith("record: attempting to initialize")
    ) {
      current.channels = Number(/nChannels: (\d+)/.exec(message)?.[1]) || null;
      current.rate = Number(/nSamplesPerSec: (\d+)/.exec(message)?.[1]) || null;
    }
  }
  return current;
}

function report() {
  const file = path.join(
    process.env.APPDATA,
    "WaffleCord",
    "Phoenix",
    "local",
    "logs",
    "discord-desktop.log",
  );
  if (!fs.existsSync(file)) throw Error("No Phoenix logs yet.");
  if (fs.statSync(file).size > 32 * 1024 * 1024) throw Error("Unexpected Phoenix log size.");
  const info = status(fs.readFileSync(file, "utf8").split(/\r?\n/));
  if (!info.started && !info.chain && !info.device) return "No capture data in this log.";
  const channels = (n) => (n === 1 ? "1 channel (mono)" : n ? n + " channels" : "unknown");
  const rows = ["WaffleCord Phoenix | Last recorded audio setup"];
  if (info.started) rows.push("Engine started  " + new Date(info.started).toLocaleString());
  if (!info.device && !info.chain)
    return rows.concat("Waiting for the first voice session.").join("\n");
  rows.push(
    "Input device    " + (info.device ?? "unknown"),
    "Windows input   " + channels(info.channels) + (info.rate ? " at " + info.rate + " Hz" : ""),
    "Phoenix chain   " + channels(info.chain),
    "Capture log     " + (info.active ? "recording started" : "idle or stopped"),
  );
  if (info.chainTime) rows.push("Chain built     " + new Date(info.chainTime).toLocaleString());
  if (info.channels === 1) rows.push("Choose a stereo input such as Voicemeeter Out B1.");
  if (info.chain === 1) rows.push("Phoenix reported a mono processing chain.");
  rows.push("Channel counts alone cannot verify what the listener hears.");
  return rows.join("\n");
}
if (require.main === module) {
  try {
    console.log(report());
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
module.exports = { status };
