"use strict";
const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const checking = process.argv.includes("--waffle-check");
const root = checking
  ? process.env.WAFFLE_CHECK_ROOT || path.join(process.resourcesPath, "../../..", "work", "smoke")
  : path.join(app.getPath("appData"), "WaffleCord");
fs.mkdirSync(root, { recursive: true });
process.env.DISCORD_USER_DATA_DIR = root;
app.setName("WaffleCord");
const settings = new (require("./Settings"))(root);
const bounds = require("./window.cjs")(settings);
const { normalize } = require("./transport.cjs");
let config = normalize(checking ? null : settings.get("voice"));
let panel;
let lastStatus;
let loaded = false;
const observe = require("./encoder.cjs")(path.join(root, "discord/logs/discord-webrtc_0"));
const report = { run: process.env.WAFFLE_TEST_ID };
const originalWindow = globalThis[Symbol.for("wafflecord.panelWindow")];
if (checking) report.vencord = Boolean(originalWindow && originalWindow !== BrowserWindow);
function finish(code) {
  fs.writeFileSync(path.join(root, "result.json"), JSON.stringify(report, null, 2));
  app.exit(code);
}
function progress() {
  if (checking && report.local && report.voice && report.panel && report.desktop) finish(0);
}
function openPanel() {
  if (panel && !panel.isDestroyed()) {
    if (panel.isMinimized()) panel.restore();
    return panel.show();
  }
  const options = {
    width: 432,
    height: 698,
    minWidth: 400,
    minHeight: 660,
    show: false,
    title: "WaffleCord • Transmit",
    backgroundColor: "#18171e",
    autoHideMenuBar: true,
    icon: path.join(process.resourcesPath, "../app.ico"),
    webPreferences: {
      preload: path.join(__dirname, "panel-preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  };
  bounds.loadWindowConfig(options);
  const PanelWindow = globalThis[Symbol.for("wafflecord.panelWindow")] || BrowserWindow;
  panel = new PanelWindow(options);
  panel.setMenu(null);
  panel.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  panel.webContents.on("will-navigate", (e) => e.preventDefault());
  panel.on("close", () => bounds.saveWindowConfig(panel));
  panel.on("closed", () => {
    panel = null;
  });
  panel.once("ready-to-show", () => {
    if (!checking) panel.showInactive();
  });
  panel.loadFile(path.join(__dirname, "panel.html")).catch(console.error);
}
function publish() {
  if (panel && !panel.isDestroyed())
    panel.webContents.send("wc:state", { config, loaded, status: lastStatus });
}
ipcMain.on("wc:ready", (e) => {
  if (e.sender !== panel?.webContents) return;
  publish();
  if (checking) {
    report.panel = true;

    progress();
  }
});
ipcMain.on("wc:configure", (e, value) => {
  if (e.sender !== panel?.webContents) return;
  config = normalize(value);
  settings.set("voice", config);
  settings.save();
  for (const c of engines) if (!c.isDestroyed()) c.send("wc:config", config);
  publish();
});
const engines = new Set();
ipcMain.on("wc:init", (e) => {
  const c = e.sender;
  if (engines.has(c)) {
    e.returnValue = config;
    return;
  }
  engines.add(c);
  c.once("destroyed", () => {
    engines.delete(c);
    loaded = engines.size > 0;
    lastStatus = null;
    publish();
  });
  e.returnValue = config;
  loaded = true;
  publish();
});
ipcMain.on("wc:status", (e, value) => {
  if (!engines.has(e.sender)) return;
  if (value?.measured)
    value.encoderChannels = value.measured.channels ?? observe(value.measured.ssrc);
  if (checking && value) report.stats = value;
  lastStatus = value;
  publish();
});
app.on("web-contents-created", (_, wc) => {
  wc.on("before-input-event", (event, input) => {
    if (input.type === "keyDown" && input.control && input.shift && input.code === "F9") {
      event.preventDefault();
      openPanel();
    }
  });
  let navigation = 0;
  if (checking)
    wc.on("did-start-navigation", (_, url, inPlace, main) => {
      if (main && !inPlace) navigation++;
    });
  wc.on("did-finish-load", async () => {
    if (!/^https:\/\/(?:[a-z]+\.)?discord\.com\//.test(wc.getURL())) return;
    const win = BrowserWindow.fromWebContents(wc);
    if (win) {
      win.setIcon(path.join(process.resourcesPath, "../app.ico"));
      win.setTitle("WaffleCord");
      if (!win.waffleTitle) {
        win.waffleTitle = true;
        win.on("page-title-updated", (e, title) => {
          e.preventDefault();
          win.setTitle(title.replace(/Discord/g, "WaffleCord"));
        });
      }
    }
    app.setAppUserModelId("local.WaffleCord.Desktop");
    if (!checking || report.testing) return;
    // Fresh profiles can reload once during initialization, destroying the first renderer.
    const generation = ++navigation;
    await new Promise((done) => setTimeout(done, 6000));
    if (generation !== navigation || wc.isDestroyed() || wc.isLoadingMainFrame() || report.testing)
      return;
    report.testing = true;
    try {
      report.desktop = await wc.executeJavaScript("Boolean(window.DiscordNative?.isRenderer)");
      report.voice = await wc.executeJavaScript(`(()=>{
                const v=window.DiscordNative.nativeModules.requireModule("discord_voice");
                return ["createVoiceConnectionWithOptions","createOwnStreamConnectionWithOptions","getInputDevices"].every(k=>typeof v[k]==="function");
            })()`);
      report.bridge = loaded;
      setTimeout(async () => {
        report.initial = report.stats?.encoderChannels;
        const snapshot = await panel.webContents.capturePage();
        fs.writeFileSync(path.join(root, "panel.png"), snapshot.toPNG());
        await panel.webContents.executeJavaScript(
          'document.querySelectorAll("#layout button")[1].click()',
        );
        setTimeout(
          () =>
            panel.webContents.executeJavaScript(
              '{const t=document.querySelector("#target");t.value="128";t.dispatchEvent(new Event("change"))}',
            ),
          200,
        );
      }, 2550);
      setTimeout(async () => {
        report.mono = report.stats?.encoderChannels;
        report.lowerTarget = report.stats?.measured?.target;
        await panel.webContents.executeJavaScript(
          'document.querySelectorAll("#layout button")[2].click()',
        );
        setTimeout(
          () =>
            panel.webContents.executeJavaScript(
              ' {const t=document.querySelector("#target");t.value="512";t.dispatchEvent(new Event("change"))}',
            ),
          200,
        );
      }, 4800);
      report.local = await wc.executeJavaScript(
        "(" + require("./native-check.cjs").toString() + ")()",
      );
      report.updates = await panel.webContents.executeJavaScript(
        'document.querySelector("#release").textContent',
      );
      progress();
    } catch (error) {
      report.error = error.message;
      finish(2);
    }
  });
  if (checking) {
    wc.on("preload-error", (_, file, err) => {
      report.preloadError = err.message;
    });
    wc.on("did-fail-load", (_, code, reason) => {
      report.failure = { code, reason };
    });
    wc.on("render-process-gone", (_, details) => {
      report.gone = details;
    });
  }
});
if (checking) {
  setTimeout(() => finish(3), 40000);
  process.on("uncaughtExceptionMonitor", (err) => {
    report.mainError = err.stack;
    fs.writeFileSync(path.join(root, "result.json"), JSON.stringify(report));
  });
}
require("./bundle.js");
app.whenReady().then(() => {
  if (!process.argv.includes("--overlay-host")) openPanel();
});
ipcMain.on("wc:pin", (e, value) => {
  if (e.sender === panel?.webContents) panel.setAlwaysOnTop(value === true);
});
if (!process.argv.includes("--overlay-host")) require("./updates.cjs")(() => panel, checking);
