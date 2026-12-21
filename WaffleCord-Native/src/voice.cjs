"use strict";
const engine = require("./engine.js");
const { ipcRenderer: ipc } = require("electron");
const { normalize, tune, sample } = require("./transport.cjs");
if (ipc) {
  let config = normalize(ipc.sendSync("wc:init"));
  const original = engine.createVoiceConnectionWithOptions;
  const active = new Set();
  ipc.on("wc:config", (_, v) => {
    config = normalize(v);
    for (const update of active) update();
  });
  // The supplied wrapper aliases stream creation to the original function. Leave that alias intact.
  engine.createVoiceConnectionWithOptions = function (user, opts, cb) {
    const conn = original.call(engine, user, opts, cb);
    if (opts?.context === "stream" || opts?.streamUserId) return conn;
    conn.getStats = (cb) => conn.getFilteredStats(65535, cb);
    const { setTransportOptions, destroy, setSelfMute } = conn;
    let previous,
      muted = opts?.selfMute ?? null,
      pending = 0,
      request = 0,
      error = null,
      statsError = null;
    const saved = {};
    const send = () => {
      if ([...active].at(-1) === update)
        ipc.send("wc:status", {
          muted,
          error: error ?? statsError,
          encoder: !!saved.audioEncoder,
          base: saved.encodingVoiceBitRate,
          measured: previous,
        });
    };
    const update = () => {
      if (!Object.keys(saved).length) return;
      try {
        setTransportOptions(tune(saved, config));
        error = null;
      } catch (err) {
        error = err.message;
      }
      send();
    };
    active.add(update);
    conn.setTransportOptions = (options) => {
      const result = setTransportOptions(tune(options, config));
      if (typeof options?.selfMute === "boolean") muted = options.selfMute;
      if (options?.audioEncoder) saved.audioEncoder = options.audioEncoder;
      if (Number.isFinite(options?.encodingVoiceBitRate))
        saved.encodingVoiceBitRate = options.encodingVoiceBitRate;
      send();
      return result;
    };
    conn.setSelfMute = (value) => {
      const result = setSelfMute(value);
      muted = !!value;
      send();
      return result;
    };
    const timer = setInterval(() => {
      const now = performance.now();
      if (pending && now - pending < 4000) return;
      if (pending) {
        previous = null;
        statsError = "Stats timed out. Retrying…";
        send();
      }
      pending = now;
      const id = ++request;
      try {
        conn.getStats((stats) => {
          if (!active.has(update) || id !== request) return;
          pending = 0;
          try {
            previous = sample(stats, previous, performance.now());
            statsError = null;
          } catch (err) {
            previous = null;
            statsError = err.message;
          }
          send();
        });
      } catch (err) {
        pending = 0;
        previous = null;
        statsError = err.message;
        send();
      }
    }, 1000);
    conn.destroy = () => {
      clearInterval(timer);
      active.delete(update);
      if (!active.size) ipc.send("wc:status", null);
      return destroy();
    };
    send();
    return conn;
  };
}
module.exports = engine;
