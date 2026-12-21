"use strict";
const { ipcRenderer, contextBridge } = require("electron");
contextBridge.exposeInMainWorld("waffle", {
  onUpdate: (cb) => {
    ipcRenderer.on("wc:update-state", (_, state) => cb(state));
    ipcRenderer.send("wc:update-action", "status");
  },
  update: (action) => ipcRenderer.send("wc:update-action", action),
  pin: (value) => ipcRenderer.send("wc:pin", value),
  configure: (value) => ipcRenderer.send("wc:configure", value),
  subscribe: (cb) => {
    ipcRenderer.on("wc:state", (_, data) => cb(data));
    ipcRenderer.send("wc:ready");
  },
});
