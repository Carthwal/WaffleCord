"use strict";
const rates = [64, 96, 128, 160, 192, 256, 320, 384, 512];
function normalize(p) {
  return {
    channels: [0, 1, 2].includes(p?.channels) ? p.channels : 2,
    rate: rates.includes(p?.rate) || p?.rate === 0 ? p.rate : 512,
  };
}
function tune(options, { channels, rate }) {
  if (!options || typeof options !== "object" || (!channels && !rate)) return options;
  const next = { ...options };
  if (rate && "encodingVoiceBitRate" in options) next.encodingVoiceBitRate = rate * 1000;
  const enc = options.audioEncoder;
  if (enc && typeof enc === "object" && /^opus$/i.test(enc.name)) {
    const codec = (next.audioEncoder = { ...enc, params: { ...enc.params } });
    if (channels) {
      codec.channels = channels;
      codec.params.stereo = channels === 2 ? "1" : "0";
    }
    if (rate) {
      next.encodingVoiceBitRate = codec.rate = rate * 1000;
      codec.params.maxaveragebitrate = String(rate * 1000);
    }
  }
  return next;
}
function sample(data, prev, now) {
  const stats = typeof data === "string" ? JSON.parse(data) : data;
  const row = stats?.outbound?.audio;
  if (!row) return null;
  const bytes = row.bytesSent;
  const delta = now - prev?.now;
  const valid =
    Number.isFinite(bytes) &&
    Number.isFinite(prev?.bytes) &&
    delta > 0 &&
    delta < 5000 &&
    bytes >= prev.bytes &&
    row.ssrc === prev.ssrc;
  return {
    bytes,
    now,
    ssrc: row.ssrc,
    kbps: valid ? Math.round((8 * (bytes - prev.bytes)) / delta) : null,
    target: Number.isFinite(row.targetMediaBitrate) ? row.targetMediaBitrate / 1000 : null,
    sampleRate: row.currentSampleRate,
    codec: row.codecName,
    packets: Number.isFinite(row.packetsSent) ? row.packetsSent : null,
    channels: [1, 2].includes(row.channels) ? row.channels : null,
  };
}
module.exports = { normalize, tune, sample };
