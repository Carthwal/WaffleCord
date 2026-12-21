import {
  cpSync as copy,
  existsSync,
  statSync,
  mkdirSync,
  readFileSync as read,
  readdirSync,
  writeFileSync as write,
} from "node:fs";
import { resolve, join, dirname } from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { extractFile, extractAll, createPackage } from "@electron/asar";
import { Resvg } from "@resvg/resvg-js";
import { stageVencord, version as vencord } from "./vencord.mjs";

process.chdir(dirname(fileURLToPath(import.meta.url)));
const candidate = process.argv[2];
if (candidate && !/^wc-\d+\.\d+\.\d+-[a-f0-9]{12}$/.test(candidate))
  throw Error("Invalid build ID");
const job = resolve("work", candidate || "local");
const host = candidate ? join(job, "runtime") : resolve("upstream/runtime");
if (!candidate && !existsSync(host)) {
  const installed = resolve(process.env.LOCALAPPDATA, "Discord/app-1.0.9275");
  copy(installed, host, { recursive: true, filter: (file) => !file.endsWith(".log") });
}
const out = resolve("dist", candidate || "WaffleCord");
const res = join(out, "resources");
const modules = join(res, "standalone_modules");
const stage = join(job, "desktop-package");
const legacy = resolve("upstream/app.asar");
const addon = "../(512) discord_voice.node";
const wrapper = "../(4th may fix) index.js";
const exe = join(out, "WaffleCord.exe");
const hash = (data) => createHash("sha256").update(data).digest("hex");
function verify(file, expected) {
  if (hash(read(file)) !== expected) throw Error("Unexpected build input " + file);
}
if (!existsSync(legacy)) {
  const response = await fetch(
    "https://raw.githubusercontent.com/KeithyTheMan/Discord-Source/8f0a059c4efe764cc63eaf8db4747c3dcc217d48/resources/app.asar",
  );
  if (!response.ok) throw Error("Desktop archive download failed " + response.status);
  const data = Buffer.from(await response.arrayBuffer());
  if (hash(data) !== "5bcdafa939f36cd98873aade4b12cd1754d99f947bcb549b28c93985ff4ee83e")
    throw Error("Unexpected archive hash");
  mkdirSync("upstream", { recursive: true });
  write(legacy, data);
}
verify(legacy, "5bcdafa939f36cd98873aade4b12cd1754d99f947bcb549b28c93985ff4ee83e");
verify(addon, "e0dfcd5ef3ef0c2ac8042204be8758e109035c62dfe1ff1465c7697fbf7503e3");
verify(wrapper, "6b9575a641ef9e62347786364bdcb679fb6d01e659b7a5d7f9cbde756cafc6a7");
const info = JSON.parse(read(join(host, "resources/build_info.json")));
if (
  info.version !== (candidate?.split("-")[1] ?? "1.0.9275") ||
  info.releaseChannel !== "stable" ||
  info.sentryDist !== "stable-win-x64"
)
  throw Error("Unexpected desktop host version or architecture");
mkdirSync(modules, { recursive: true });
for (const file of readdirSync(host)) {
  if (
    ["resources", "modules", "Discord.exe", "app.ico"].includes(file) ||
    file.startsWith("updater")
  )
    continue;
  copy(join(host, file), join(out, file), { recursive: true });
}
for (const dir of readdirSync(join(host, "modules"))) {
  const name = dir.replace(/-\d+$/, "");
  if (!/^discord_[a-z0-9_]+$/.test(name)) continue;
  const to = join(modules, name);
  copy(join(host, "modules", dir, name), to, {
    recursive: true,
    filter: (file, dest) => {
      if (existsSync(dest) && statSync(file).isFile() && hash(read(dest)) === hash(read(file)))
        return false;
      return (
        name !== "discord_voice" ||
        !/[\\/](discord_voice\.node|index\.js|manifest\.json)$/.test(file) ||
        file.includes("node_modules")
      );
    },
  });
}
const voice = join(modules, "discord_voice");
copy(addon, join(voice, "discord_voice.node"));
copy(wrapper, join(voice, "engine.js"));
copy("src/voice.cjs", join(voice, "index.js"));
copy("src/transport.cjs", join(voice, "transport.cjs"));
write(
  join(res, "build_info.json"),
  JSON.stringify({ ...info, disableUpdater: true, standaloneModules: true, vencord }),
);
const manualUpdates = process.env.WAFFLE_MANUAL_UPDATES === "1";
write(
  join(res, "waffle-tools.json"),
  JSON.stringify({ node: process.execPath, project: process.cwd(), manualUpdates }),
);
copy(join(host, "resources/bootstrap"), join(res, "bootstrap"), { recursive: true });
extractAll(join(host, "resources/app.asar"), stage);
copy("src", stage, { recursive: true, filter: (file) => !file.endsWith("voice.cjs") });
const manifest = JSON.parse(read(join(stage, "package.json")));
write(
  join(stage, "package.json"),
  JSON.stringify({
    ...manifest,
    name: "wafflecord",
    productName: "WaffleCord",
    version: info.version,
    main: "main.cjs",
  }),
);
const original = extractFile(legacy, "index.js").toString();
const start = original.indexOf("function saveWindowConfig(");
const end = original.indexOf("function webContentsSend(", start);
if (start < 0 || end < start) throw Error("Missing desktop window source");
write(
  join(stage, "window.cjs"),
  [
    '"use strict"; const _electron2={default:require("electron")};',
    "module.exports = function(appSettings){const MIN_WIDTH=400, MIN_HEIGHT=578, MIN_VISIBLE_ON_SCREEN=32;",
    original.slice(start, end),
    "return { saveWindowConfig, loadWindowConfig }; };",
  ].join("\n"),
);
write(join(stage, "Settings.js"), extractFile(legacy, "common/Settings.js"));
const loader = join(job, "vencord-loader");
await stageVencord(loader, manualUpdates);
await createPackage(stage, join(res, "_app.asar"));
await createPackage(loader, join(res, "app.asar"));
const png = Buffer.from(
  new Resvg(read("src/logo.svg"), { fitTo: { mode: "width", value: 256 } }).render().asPng(),
);
const header = Buffer.from([0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0, 32, 0, 0, 0, 0, 0, 22, 0, 0, 0]);
header.writeUInt32LE(png.length, 14);
const icon = join(out, "app.ico");
write(icon, Buffer.concat([header, png]));
copy(join(host, "Discord.exe"), exe);

console.log("Built", exe);
