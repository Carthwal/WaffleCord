"use strict";
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { createHash } = require("node:crypto");
const { createBrotliDecompress } = require("node:zlib");
const { pipeline } = require("node:stream/promises");
const tar = require("tar-stream");
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const digest = /^[a-f0-9]{64}$/;
const integer = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 99999999;
function compare(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}
function release(m) {
  const v = m.full?.host_version;
  if (!Array.isArray(v) || v.length !== 3 || !v.every(integer)) throw Error("Invalid host version");
  const version = v.join(".");
  const packages = [];
  function add(p, name = "") {
    if (
      !p ||
      !Array.isArray(p.host_version) ||
      p.host_version.join(".") !== version ||
      !digest.test(p.package_sha256) ||
      !Number.isSafeInteger(p.package_size) ||
      p.package_size < 1 ||
      p.package_size > 300 * 1024 * 1024
    )
      throw Error("Invalid package for " + (name || "desktop"));
    const url = new URL(p.url);
    const suffix = name ? name + "/" + p.module_version + "/" : "";
    if (
      ![
        "dl.discordapp.net",
        "stable.dl2.discordapp.net",
        "dl2.discordapp.net",
        "stable.dl.discordapp.net",
      ].includes(url.hostname) ||
      url.protocol !== "https:" ||
      url.port ||
      url.username ||
      url.password ||
      url.pathname !== "/distro/app/stable/win/x64/" + version + "/" + suffix + "full.distro"
    )
      throw Error("Unexpected Discord package address for " + (name || "desktop"));
    packages.push({
      name,
      url: p.url,
      size: p.package_size,
      hash: p.package_sha256,
      revision: p.module_version ?? 0,
    });
  }
  add(m.full);
  const revisions = {};
  const names = Object.keys(m.modules).sort();
  if (names.length > 64) throw Error("Too many desktop modules");
  for (const name of names) {
    if (!/^discord_[a-z0-9_]{1,60}$/.test(name) || !integer(m.modules[name]?.full?.module_version))
      throw Error("Invalid native module");
    revisions[name] = m.modules[name].full.module_version;
    add(m.modules[name].full, name);
  }
  for (const key of [
    "discord_desktop_core",
    "discord_voice",
    "discord_utils",
    "discord_hook",
    ...m.required_modules,
  ])
    if (!Object.hasOwn(revisions, key)) throw Error("Missing native module " + key);
  const bytes = packages.reduce((n, p) => n + p.size, 0);
  if (bytes > 600 * 1024 * 1024) throw Error("Desktop download exceeds size limit");
  const fingerprint = sha(JSON.stringify(packages.map((p) => [p.name, p.hash])));
  return { version, revisions, fingerprint, bytes, packages };
}
function newer(next, current) {
  const delta = compare(
    next.version.split(".").map(Number),
    current.version.split(".").map(Number),
  );
  if (delta !== 0) return delta > 0;
  for (const [k, rev] of Object.entries(current.revisions ?? {}))
    if (next.revisions[k] !== undefined && next.revisions[k] < rev)
      throw Error("Discord offered an older module revision");
  return current.fingerprint !== next.fingerprint;
}
async function download(url, limit, timeout) {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeout), redirect: "error" });
  if (!response.ok) throw Error("Discord download returned HTTP " + response.status);
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body) {
    total += chunk.length;
    if (total > limit) throw Error("Oversized download");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function latest() {
  const url =
    "https://updates.discord.com/distributions/app/manifests/latest?channel=stable&platform=win&arch=x64&platform_version=" +
    encodeURIComponent(os.release());
  return release(JSON.parse(await download(url, 2 * 1024 * 1024, 18000)));
}
async function getPackage(p) {
  const file = path.join(__dirname, "work", "packages", p.hash);
  const valid = (b) => b.length === p.size && sha(b) === p.hash;
  if (fs.existsSync(file) && fs.statSync(file).size === p.size) {
    const bytes = fs.readFileSync(file);
    if (valid(bytes)) return bytes;
  }
  const bytes = await download(p.url, p.size, 240000);
  if (!valid(bytes)) throw Error("Package hash mismatch for " + (p.name || "desktop"));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, bytes);
  return bytes;
}
function safeName(name) {
  return (
    name.length < 400 &&
    name
      .split("/")
      .every(
        (part) =>
          part.length > 0 &&
          !/[. ]$|[\\:*?"<>|\x00-\x1f]/.test(part) &&
          !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part),
      )
  );
}
async function unpack(bytes, root, budget = 900 * 1024 * 1024) {
  const archive = tar.extract();
  const input = pipeline([bytes], createBrotliDecompress(), archive);
  const output = (async () => {
    let expected = null,
      total = 0;
    for await (const entry of archive) {
      const { type, name, size } = entry.header;
      total += size;
      if (
        type !== "file" ||
        !Number.isSafeInteger(size) ||
        size < 0 ||
        total > Math.min(budget, 900 * 1024 * 1024)
      )
        throw Error("Invalid archive entry");
      if (!expected) {
        if (name !== "delta_manifest.json" || size > 8 * 1024 * 1024)
          throw Error("Unsupported package format");
        const pieces = [];
        for await (const data of entry) pieces.push(data);
        const meta = JSON.parse(Buffer.concat(pieces));
        if (meta.manifest_version !== 1) throw Error("Unsupported file manifest");
        expected = new Map(Object.entries(meta.files));
        if (!expected.size || expected.size > 25000) throw Error("Invalid file count");
        continue;
      }
      const relative = name.slice(6);
      const want = expected.get(relative)?.New?.Sha256;
      if (!name.startsWith("files/") || !safeName(relative) || !digest.test(want))
        throw Error("Unexpected archive member " + name);
      const dest = path.join(root, relative);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const hash = createHash("sha256");
      const fd = fs.openSync(dest, "wx");
      try {
        for await (const data of entry) {
          hash.update(data);
          if (fs.writeSync(fd, data) !== data.length) throw Error("Incomplete write");
        }
      } finally {
        fs.closeSync(fd);
      }
      if (hash.digest("hex") !== want) throw Error("File hash mismatch " + name);
      expected.delete(relative);
    }
    if (!expected || expected.size !== 0) throw Error("Incomplete Discord archive");
    return total;
  })();
  const [, size] = await Promise.all([input, output]);
  return size;
}
module.exports = { release, newer, latest, getPackage, unpack, safeName };
