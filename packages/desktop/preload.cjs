const { resolve } = require("node:path");
const { contextBridge } = require("lynxtron");
const { server, http } = require("./config.json");
const { createFetch } = require(resolve(__dirname, http));

contextBridge.exposeInLynxBTS({ sveltynxDesktopHost: true, sveltynxFetch: createFetch(server) });
