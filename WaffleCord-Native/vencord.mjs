import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const version = "6955774";
const assets = [
  ["patcher.js", 898580560, "1b26d9ba0fe4cfce0eee4ce390832c9d2fd4404d2a051483e745eb1cb9218d5d"],
  ["preload.js", 898580645, "9aad4119b4fde869350be82503ab69d25758ba5ac13afe57a3bad447369fbce6"],
  ["renderer.css", 898580665, "14f0f585b4f496178d9f704543b87868a1a7e8bc358516c5707937bbc2fed1b5"],
  ["renderer.js", 898580699, "c01d4f0a18d9cbeb83cb3888403a0a2836e2fa15438d7c95d70c1aa93782db2a"],
];
const verified = (bytes, hash) => createHash("sha256").update(bytes).digest("hex") === hash;

export async function stageVencord(directory, manualUpdates = false) {
  const cache = join("work", "vencord", version);
  await mkdir(cache, { recursive: true });
  await mkdir(directory, { recursive: true });
  await Promise.all(
    assets.map(async ([name, id, hash]) => {
      const file = join(cache, name);
      let bytes;
      try {
        bytes = await readFile(file);
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
      if (!bytes || !verified(bytes, hash)) {
        const url =
          "https://api.github.com/repos/Vendicated/Vencord/releases/assets/" + id + "?download=1";
        const response = await fetch(url, {
          headers: { Accept: "application/octet-stream" },
          signal: AbortSignal.timeout(45000),
        });
        if (!response.ok)
          throw Error("Vencord download failed for " + name + ": HTTP " + response.status);
        const chunks = [];
        let size = 0;
        for await (const chunk of response.body) {
          size += chunk.length;
          if (size > 2 * 1024 ** 2) throw Error("Oversized Vencord asset " + name);
          chunks.push(chunk);
        }
        bytes = Buffer.concat(chunks);
        if (!verified(bytes, hash)) throw Error("Unexpected Vencord asset " + name);
        await writeFile(file, bytes);
      }
      await writeFile(join(directory, name), bytes);
    }),
  );
  await writeFile(
    join(directory, "package.json"),
    '{"name":"wafflecord-legacy-loader","main":"index.cjs"}',
  );
  await writeFile(
    join(directory, "index.cjs"),
    `
const path = require("node:path");
const electron = require("electron");
const smoke = process.argv.includes("--waffle-check");
const root = smoke ? process.env.WAFFLE_CHECK_ROOT : path.join(electron.app.getPath("appData"), "WaffleCord");
process.env.VENCORD_USER_DATA_DIR = path.join(root, "Vencord");
process.env.DISABLE_UPDATER_AUTO_PATCHING = "1";
${
  manualUpdates
    ? `const fs = require("node:fs");
const settingsDirectory = path.join(process.env.VENCORD_USER_DATA_DIR, "settings");
fs.mkdirSync(settingsDirectory, { recursive: true });
try {
  fs.writeFileSync(path.join(settingsDirectory, "settings.json"),
    '{"autoUpdate":false,"autoUpdateNotification":false}', { flag: "wx" });
} catch (error) {
  if (error.code !== "EEXIST") throw error;
}`
    : ""
}
// Capture Electron's constructor so Vencord only wraps Discord's windows.
globalThis[Symbol.for("wafflecord.panelWindow")] = electron.BrowserWindow;
require("./patcher.js");
`,
  );
}
