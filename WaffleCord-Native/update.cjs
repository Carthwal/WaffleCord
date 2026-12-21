"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const { latest, newer, getPackage, unpack } = require("./releases.cjs");
process.chdir(__dirname);
const state = path.resolve("dist/current.json");
const link = path.resolve("../WaffleCord.lnk");
const ps = path.join(process.env.SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe");
function notify(kind, message) {
  if (process.connected) process.send({ kind, message }, () => {});
  console.log(message);
}
function windows(command, env) {
  // PowerShell 7 may export modules incompatible with the inbox Windows PowerShell host.
  const childEnv = { ...process.env, ...env };
  for (const key in childEnv) if (key.toLowerCase() === "psmodulepath") delete childEnv[key];
  execFileSync(
    ps,
    ["-NoProfile", "-NonInteractive", "-Command", "$ErrorActionPreference='Stop'; " + command],
    {
      windowsHide: true,
      timeout: 45000,
      env: childEnv,
    },
  );
}
function activate(name, record) {
  const dir = path.resolve("dist", name);
  const temp = path.resolve("dist", name + ".lnk");
  windows(
    `
    $shell=New-Object -ComObject WScript.Shell
    $shortcut=$shell.CreateShortcut($env:WC_LINK)
    $shortcut.TargetPath=Join-Path $env:WC_DIR 'WaffleCord.exe'
    $shortcut.WorkingDirectory=$env:WC_DIR
    $shortcut.IconLocation=(Join-Path $env:WC_DIR 'app.ico')+',0'
    $shortcut.Description='WaffleCord desktop with live voice controls'
    $shortcut.Save()
    if ($shell.CreateShortcut($env:WC_LINK).TargetPath -ne $shortcut.TargetPath) {throw 'Shortcut verification failed'}
  `,
    { WC_DIR: dir, WC_LINK: temp },
  );
  const next = state + "." + name;
  fs.writeFileSync(next, JSON.stringify({ ...record, name }, null, 2), { flag: "wx" });
  fs.renameSync(temp, link);
  fs.renameSync(next, state);
}
function run(script, id, timeout) {
  execFileSync(process.execPath, [script, id], {
    windowsHide: true,
    timeout,
    stdio: ["ignore", "inherit", "inherit"],
  });
}
async function install(rel) {
  const id = "wc-" + rel.version + "-" + randomBytes(6).toString("hex");
  const job = path.resolve("work", id);
  fs.mkdirSync(job);
  const runtime = path.join(job, "runtime");
  const { packages, ...record } = rel;
  record.vencord = (await import("./vencord.mjs")).version;
  const reserve = fs.statfsSync(job);
  if (reserve.bavail * reserve.bsize < 2 * 1024 ** 3)
    throw Error("Free 2 GB to stage the desktop update.");
  let budget = 1500 * 1024 ** 2;
  try {
    for (const [i, p] of packages.entries()) {
      notify("busy", "Verifying package " + (i + 1) + " of " + packages.length);
      const dest = p.name
        ? path.join(runtime, "modules", p.name + "-" + p.revision, p.name)
        : runtime;
      const bytes = await getPackage(p);
      budget -= await unpack(bytes, dest, budget);
    }
    notify("busy", "Checking the Windows publisher");
    windows(
      `
      $signature=Get-AuthenticodeSignature -LiteralPath $env:WC_HOST
      if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch '^CN=Discord Inc\\.,') {throw 'Unrecognized Windows publisher'}
    `,
      { WC_HOST: path.join(runtime, "Discord.exe") },
    );
    notify("busy", "Building WaffleCord " + rel.version);
    run("build.mjs", id, 120000);
    notify("busy", "Testing native voice and stereo");
    run("check.cjs", id, 60000);
    activate(id, record);
    notify("ready", "Updated to " + rel.version + ". Quit and reopen from the shortcut.");
  } finally {
    // Only the extracted inputs in this unique job are temporary. Preserve test reports.
    for (const name of ["runtime", "desktop-package"]) {
      const tmp = path.join(job, name);
      if (fs.existsSync(tmp) && fs.realpathSync(tmp) === tmp)
        fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 2 });
    }
  }
}
async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === "--activate-bundled") {
    const record = JSON.parse(fs.readFileSync(state, "utf8"));
    const { name } = record;
    if (!/^wc-\d+\.\d+\.\d+-[a-f0-9]{12}$/.test(name)) throw Error("Invalid bundled Legacy build");
    const runtime = path.resolve("dist", name);
    const resources = path.join(runtime, "resources");
    for (const file of [
      path.join(runtime, "WaffleCord.exe"),
      path.join(resources, "app.asar"),
      path.join(resources, "_app.asar"),
    ])
      if (!fs.statSync(file).isFile()) throw Error("Missing bundled Legacy file " + file);
    fs.writeFileSync(
      path.join(resources, "waffle-tools.json"),
      JSON.stringify({ node: process.execPath, project: __dirname, manualUpdates: true }),
    );
    activate(name, record);
    return;
  }
  const installing = args.includes("--install");
  const rel = await latest();
  const developmentBuild = "dist/WaffleCord/resources/build_info.json";
  const currentPath = fs.existsSync(state) ? state : developmentBuild;
  const current = fs.existsSync(currentPath)
    ? JSON.parse(fs.readFileSync(currentPath, "utf8"))
    : null;
  const { version: vencord } = await import("./vencord.mjs");
  const available =
    current === null ||
    newer(rel, current) ||
    (rel.version === current.version && current.vencord !== vencord);
  if (!available) {
    notify("current", "Discord " + current.version + " is current");
    return;
  }
  if (!installing) {
    notify("available", "Discord " + rel.version + " · " + Math.ceil(rel.bytes / 1048576) + " MB");
    return;
  }
  fs.mkdirSync("work", { recursive: true });
  fs.mkdirSync("dist", { recursive: true });
  const lock = path.resolve("work/update.lock");
  if (fs.existsSync(lock)) {
    const pid = Number(fs.readFileSync(lock, "utf8"));
    if (Number.isSafeInteger(pid) && pid > 0) {
      try {
        process.kill(pid, 0);
        throw Error("Update already running");
      } catch (err) {
        if (err.code !== "ESRCH") throw err;
      }
    }
    fs.unlinkSync(lock);
  }
  fs.writeFileSync(lock, String(process.pid), { flag: "wx" });
  try {
    await install(rel);
  } finally {
    fs.unlinkSync(lock);
  }
}
main().catch((err) => {
  console.error(err);
  notify("error", String(err.message).split("\n")[0].slice(0, 105));
  process.exitCode = 1;
});
