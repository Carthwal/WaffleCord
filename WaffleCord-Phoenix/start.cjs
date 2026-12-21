"use strict";
const path = require("node:path"),
  fs = require("node:fs");
const { spawn } = require("node:child_process");
const { directory, verify } = require("./stereo.cjs");
const check = process.argv.includes("--check");
function start() {
  verify();
  const profile = check
    ? path.join(__dirname, "work", "verify")
    : path.join(process.env.APPDATA, "WaffleCord", "Phoenix");
  const env = { ...process.env };
  for (const [key, sub] of Object.entries({
    LIBDISCORD_DATA_DIR: "local",
    LIBDISCORD_ROAMING_DIR: "roaming",
    DISCORD_USER_DATA_DIR: "desktop",
    APPDATA: "appdata",
    LOCALAPPDATA: "localappdata",
  })) {
    env[key] = path.join(profile, sub);
    fs.mkdirSync(env[key], { recursive: true });
  }
  const exe = path.join(directory, "Discord.exe");
  const child = spawn(exe, check ? ["--startup-self-test"] : [], {
    cwd: directory,
    env,
    windowsHide: check,
    detached: !check,
    stdio: "ignore",
  });
  child.once("error", (e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
  if (check) {
    const timer = setTimeout(() => {
      console.error("Phoenix startup timed out");
      process.exitCode = 1;
      child.kill();
    }, 20000);
    child.once("close", (code) => {
      clearTimeout(timer);
      console.log("Startup check", code);
      if (code !== 0) process.exitCode = 1;
    });
  } else child.unref();
}
try {
  start();
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
