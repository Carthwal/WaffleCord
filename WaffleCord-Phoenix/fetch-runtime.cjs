"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { unpack } = require("../WaffleCord-Native/releases.cjs");

const runtime = {
  url: "https://stable.dl2.discordapp.net/distro/phoenix/stable/win/x64/2.0.101989/full.distro",
  size: 231400509,
  hash: "4872f0c8317f39320c6374387dd04417b77ea5ba38b9755d575bc2268393d9cb",
};

function verifiedPackage(bundled) {
  if (bundled) {
    if (fs.statSync(bundled).size !== runtime.size)
      throw Error("Bundled Phoenix package length mismatch");
    const bytes = fs.readFileSync(bundled);
    if (createHash("sha256").update(bytes).digest("hex") !== runtime.hash)
      throw Error("Bundled Phoenix package SHA-256 mismatch");
    return bytes;
  }
  const directory = path.join(__dirname, "..", "WaffleCord-Native", "work", "packages");
  const cache = path.join(directory, runtime.hash);
  if (fs.existsSync(cache) && fs.statSync(cache).size === runtime.size) {
    const bytes = fs.readFileSync(cache);
    if (createHash("sha256").update(bytes).digest("hex") === runtime.hash) return bytes;
  }
  fs.mkdirSync(directory, { recursive: true });
  const temporary = cache + "." + process.pid + ".download";
  try {
    const curl = path.join(process.env.SystemRoot, "System32", "curl.exe");
    const result = spawnSync(
      curl,
      [
        "--fail",
        "--silent",
        "--show-error",
        "--proto",
        "=https",
        "--max-time",
        "300",
        "--max-filesize",
        String(runtime.size),
        "--output",
        temporary,
        runtime.url,
      ],
      { stdio: "inherit", windowsHide: true, timeout: 305000 },
    );
    if (result.error) throw result.error;
    if (result.status !== 0) throw Error("Phoenix CDN download failed with code " + result.status);
    if (fs.statSync(temporary).size !== runtime.size)
      throw Error("Phoenix package length mismatch");
    const bytes = fs.readFileSync(temporary);
    if (createHash("sha256").update(bytes).digest("hex") !== runtime.hash)
      throw Error("Phoenix package SHA-256 mismatch");
    fs.renameSync(temporary, cache);
    return bytes;
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

async function main() {
  const dest = process.argv[2];
  const bundled = process.argv[3];
  if (!dest || process.argv.length > 4)
    throw Error("Expected a new staging directory and optional bundled package");
  const bytes = verifiedPackage(bundled);
  fs.mkdirSync(dest);
  console.log("Extracting verified Discord Phoenix 2.0.101989 runtime");
  await unpack(bytes, dest);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
