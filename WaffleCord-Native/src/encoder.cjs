"use strict";
const fs = require("node:fs");

// Native stats omit channel count. Match the Opus send configuration to this stream.
function parseChannels(text, ssrc) {
  if (!Number.isSafeInteger(ssrc)) return null;
  const lines = text.split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (
      !line.includes("AudioSendStream::ConfigureStream:") ||
      !line.includes("ssrc: " + ssrc + ",")
    )
      continue;
    const match = /format: \{name: opus,.*?parameters: \{[^}]*?\bstereo: ([01])\b/i.exec(line);
    if (match) return Number(match[1]) + 1;
  }
  return null;
}
function observer(file) {
  let previous,
    channel = null,
    offset = 0,
    partial = "";
  return (ssrc) => {
    if (!Number.isSafeInteger(ssrc)) return null;
    let fd;
    try {
      if (!fs.existsSync(file)) return null;
      fd = fs.openSync(file, "r");
      const size = fs.fstatSync(fd).size;
      if (previous !== ssrc || size < offset) {
        previous = ssrc;
        channel = null;
        offset = 0;
        partial = "";
      }
      const start = Math.max(offset, size - 262144);
      if (start === size) return channel;
      const buf = Buffer.alloc(size - start);
      const count = fs.readSync(fd, buf, 0, buf.length, start);
      const text = (start === offset ? partial : "") + buf.toString("utf8", 0, count);
      offset = start + count;
      partial = text.slice(text.lastIndexOf("\n") + 1).slice(-4096);
      channel = parseChannels(text, ssrc) ?? channel;
      return channel;
    } catch (err) {
      if (err.code !== "ENOENT") console.warn("Voice log unavailable", err.message);
      return null;
    } finally {
      if (fd !== undefined) fs.closeSync(fd);
    }
  };
}
module.exports = observer;
module.exports.parseChannels = parseChannels;
