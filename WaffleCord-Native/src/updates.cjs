"use strict";
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { ipcMain, app } = require("electron");

module.exports = function setupUpdates(getPanel, checking) {
  const tools = JSON.parse(
    fs.readFileSync(path.join(process.resourcesPath, "waffle-tools.json"), "utf8"),
  );
  let state = { kind: "idle", message: "Discord " + app.getVersion() };
  let running = false;
  function publish(next = state) {
    state = next;
    const panel = getPanel();
    if (panel && !panel.isDestroyed()) panel.webContents.send("wc:update-state", state);
  }
  function check(install = false) {
    if (running || state.kind === "ready") return;
    if (!install && !checking) {
      const current = path.join(tools.project, "dist/current.json");
      if (fs.existsSync(current)) {
        try {
          const record = JSON.parse(fs.readFileSync(current, "utf8"));
          if (record.name !== path.basename(path.dirname(process.execPath))) {
            publish({ kind: "ready", message: "Update ready. Quit and reopen from the shortcut." });
            return;
          }
        } catch (err) {
          console.warn("Cannot read desktop version", err);
        }
      }
    }
    running = true;
    publish({
      kind: "busy",
      message: install ? "Starting download…" : "Checking for Discord updates…",
    });
    const child = spawn(
      tools.node,
      [path.join(tools.project, "update.cjs"), ...(install ? ["--install"] : [])],
      {
        cwd: tools.project,
        env: tools.manualUpdates ? { ...process.env, WAFFLE_MANUAL_UPDATES: "1" } : process.env,
        windowsHide: true,
        stdio: ["ignore", "ignore", "ignore", "ipc"],
      },
    );
    child.on("message", (msg) => publish(msg));
    child.once("error", (err) => {
      running = false;
      publish({
        kind: "error",
        message: "Updater unavailable. Check the project folder and Node.js.",
      });
      console.warn(err);
    });
    child.once("exit", () => {
      running = false;
      if (state.kind === "busy")
        publish({ kind: "error", message: "Update stopped. Run pnpm update:desktop for details." });
    });
  }
  ipcMain.on("wc:update-action", (event, action) => {
    if (event.sender !== getPanel()?.webContents) return;
    if (action === "status") publish();
    if (action === "check") check();
    if (!checking && action === "install" && state.kind === "available") check(true);
  });
  if (!tools.manualUpdates) {
    setTimeout(() => check(), checking ? 1000 : 6000);
    setInterval(() => check(), 6 * 60 * 60 * 1000);
  }
};
