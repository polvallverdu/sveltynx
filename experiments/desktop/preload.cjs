const { contextBridge } = require("@lynx-js/lynxtron/context-bridge");

contextBridge.exposeInLynxBTS({
	async sveltynxFetch({ url, method, headers, body }) {
		const address = new URL(url);
		if (address.origin !== "http://127.0.0.1:4173") {
			throw new Error("This experiment only serves local Notes requests");
		}

		const response = await fetch(address, {
			method,
			headers,
			body: typeof body === "object" ? Buffer.from(body.base64, "base64") : body,
			redirect: "manual",
			signal: AbortSignal.timeout(10_000),
		});
		return {
			url: response.url,
			status: response.status,
			statusText: response.statusText,
			headers: [...response.headers],
			body: { base64: Buffer.from(await response.arrayBuffer()).toString("base64") },
		};
	},
});
