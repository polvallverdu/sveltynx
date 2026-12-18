const { contextBridge } = require("@lynx-js/lynxtron/context-bridge");
const { server, http } = require("./config.json");
const { createFetch } = require(http);

contextBridge.exposeInLynxBTS({ sveltynxDesktopHost: true, sveltynxFetch: createFetch(server) });
