"use strict";
module.exports = async function nativeCheck() {
  const v = window.DiscordNative.nativeModules.requireModule("discord_voice");
  const c = v.createVoiceConnectionWithOptions(
    "1",
    {
      address: "127.0.0.1",
      port: 59998,
      ssrc: 1234,
      audioSsrc: 1234,
      videoSsrcs: [],
      rtxSsrcs: [],
      modes: [],
      experiments: [],
      selfMute: true,
      selfDeaf: true,
      selfVideo: false,
    },
    () => {},
  );
  try {
    c.setSelfMute(true);
    c.setTransportOptions({
      audioEncoder: {
        name: "opus",
        type: 120,
        freq: 48000,
        pacsize: 960,
        channels: 1,
        rate: 64000,
      },
      encodingVoiceBitRate: 64000,
    });
    await new Promise((resolve) => setTimeout(resolve, 7100));
    return {
      functions: [
        "setDesktopSource",
        "setDesktopSourceWithOptions",
        "setGoLiveDevices",
        "setOnSoundshare",
        "getStats",
      ].filter((k) => typeof c[k] === "function"),
      stream: typeof v.createOwnStreamConnectionWithOptions === "function",
    };
  } finally {
    c.destroy();
  }
};
