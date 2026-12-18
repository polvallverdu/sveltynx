const { CookieJar } = require("tough-cookie");

const redirectStatuses = new Set([301, 302, 303, 307, 308]);

function createFetch(server) {
	const origin = server ? new URL(server).origin : null;
	const cookies = new CookieJar();

	return async ({ url, method, headers: initialHeaders, body: initialBody }) => {
		let address = new URL(url);
		if (address.origin !== origin || !["http:", "https:"].includes(address.protocol)) {
			throw new Error("The desktop host can only fetch from its configured HTTP server");
		}

		const headers = new Headers(initialHeaders);
		let body =
			typeof initialBody === "object" ? Buffer.from(initialBody.base64, "base64") : initialBody;
		const signal = AbortSignal.timeout(10_000);
		for (let redirects = 0; redirects <= 20; redirects++) {
			const cookie = await cookies.getCookieString(address.href);
			if (cookie) headers.set("cookie", cookie);
			else headers.delete("cookie");

			const response = await fetch(address, { method, headers, body, redirect: "manual", signal });
			for (const value of response.headers.getSetCookie()) {
				await cookies.setCookie(value, address.href, { ignoreError: true });
			}

			const location = response.headers.get("location");
			const next = location && redirectStatuses.has(response.status) && new URL(location, address);
			if (!next || next.origin !== origin) {
				return {
					url: response.url,
					status: response.status,
					statusText: response.statusText,
					headers: [...response.headers].filter(([name]) => name !== "set-cookie"),
					body: { base64: Buffer.from(await response.arrayBuffer()).toString("base64") },
				};
			}

			await response.body?.cancel();
			if (
				(response.status === 303 && method !== "HEAD") ||
				((response.status === 301 || response.status === 302) && method === "POST")
			) {
				method = "GET";
				body = undefined;
				headers.delete("content-type");
				headers.delete("content-length");
			}
			address = next;
		}
		throw new Error("The desktop request exceeded the redirect limit");
	};
}

module.exports = { createFetch };
