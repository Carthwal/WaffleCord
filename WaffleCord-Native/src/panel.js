"use strict";
const el = (id) => document.getElementById(id);
const buttons = [...el("layout").children];
let config,
  recent = [],
  last,
  source;
for (const rate of [64, 96, 128, 160, 192, 256, 320, 384, 512])
  el("target").add(new Option(rate + " kb/s", rate));
buttons.forEach(
  (btn, channels) => (btn.onclick = () => window.waffle.configure({ ...config, channels })),
);
el("target").onchange = (e) => window.waffle.configure({ ...config, rate: Number(e.target.value) });
el("reset").onclick = () => window.waffle.configure({ rate: 0, channels: 0 });
el("top").onchange = (e) => window.waffle.pin(e.target.checked);
function plot() {
  const ctx = document.querySelector("canvas").getContext("2d");
  ctx.clearRect(0, 0, 704, 122);
  ctx.fillStyle = "#39363f";
  for (let y = 10; y < 122; y += 35) ctx.fillRect(0, y, 704, 2);
  const max = Math.max(96, config.rate, ...recent);
  ctx.fillStyle = "#ffc66d";
  recent.forEach((v, i) => {
    if (v == null) return;
    const height = Math.max(2, (106 * v) / max);
    ctx.beginPath();
    ctx.roundRect(686 - (recent.length - 1 - i) * 23, 116 - height, 15, height, 5);
    ctx.fill();
  });
}
window.waffle.subscribe(({ config: values, loaded, status }) => {
  config = values;
  const reading = status?.measured;
  el("badge").textContent = !loaded
    ? "Standby"
    : !status
      ? "Ready"
      : status.muted
        ? "Muted"
        : "Voice";
  el("mode").textContent = !status
    ? "No connection"
    : reading?.kbps != null
      ? "Measured rate"
      : "Awaiting stats";
  el("rate").textContent = reading?.kbps ?? "—";
  el("packets").textContent = reading?.packets?.toLocaleString() ?? "—";
  el("channels").textContent =
    status?.encoderChannels === 2 ? "Stereo" : status?.encoderChannels === 1 ? "Mono" : "—";
  el("target").value = config.rate;
  buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(i === config.channels)));
  el("actual").textContent = reading?.target == null ? "—" : reading.target + " kb/s";
  el("codec").textContent = reading?.sampleRate
    ? (reading.codec || "Audio").toUpperCase() + " · " + reading.sampleRate / 1000 + " kHz"
    : "—";
  if (!reading || source !== reading.ssrc) recent = [];
  source = reading?.ssrc;
  if (reading && reading.now !== last) {
    recent.push(reading.kbps);
    recent = recent.slice(-30);
  }
  last = reading?.now;
  plot();
  const mismatch = config.rate && reading?.target && config.rate !== reading.target;
  el("detail").textContent =
    status?.error ||
    (mismatch
      ? "The engine reports " +
        reading.target +
        " kb/s despite the " +
        config.rate +
        " kb/s request. The graph shows bytes actually sent."
      : null) ||
    (!status
      ? "Join a call to see outbound audio. Encoder requests apply to voice only."
      : !status.encoder
        ? "Waiting for Discord to configure the voice encoder."
        : "Discord target " +
          (status.base ? status.base / 1000 + " kb/s" : "unknown") +
          ". Actual output can vary with speech, input hardware and network limits.");
});
window.waffle.onUpdate(({ kind, message }) => {
  const btn = el("update");
  el("release").textContent = message;
  el("release").title = message;
  btn.hidden = kind === "busy" || kind === "ready";
  btn.textContent =
    kind === "available" ? "Install update" : kind === "error" ? "Retry" : "Check for updates";
  btn.onclick = () => window.waffle.update(kind === "available" ? "install" : "check");
});
