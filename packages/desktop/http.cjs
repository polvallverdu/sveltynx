const { CookieJar } = require("tough-cookie");

const redirectStatuses = new Set([301, 302, 303, 307, 308]);
const requestBodyHeaders = [
	"content-encoding",
	"content-language",
	"content-length",
	"content-location",
	"content-type",
];

function httpAddress(url, base) {
	const address = new URL(url, base);
	if (!["http:", "https:"].includes(address.protocol) || address.username || address.password) {
		throw new TypeError("Expected an HTTP or HTTPS URL without embedded authentication");
	}
	return address;
}

function createFetch(server) {
	const origin = server ? new URL(server).origin : null;
	const cookies = new CookieJar();

	return async ({ url, method, headers: initialHeaders, body: initialBody }) => {
		let address = httpAddress(url);

		const headers = new Headers(initialHeaders);
		let body =
			initialBody && typeof initialBody === "object"
				? Buffer.from(initialBody.base64, "base64")
				: initialBody;
		const signal = AbortSignal.timeout(10_000);
		for (let redirects = 0; redirects <= 20; redirects++) {
			const cookie = address.origin === origin && (await cookies.getCookieString(address.href));
			if (cookie) headers.set("cookie", cookie);
			else headers.delete("cookie");

			const response = await fetch(address, { method, headers, body, redirect: "manual", signal });
			if (address.origin === origin) {
				for (const value of response.headers.getSetCookie()) {
					await cookies.setCookie(value, address.href, { ignoreError: true });
				}
			}

			const location = response.headers.get("location");
			if (!location || !redirectStatuses.has(response.status)) {
				return {
					url: response.url,
					status: response.status,
					statusText: response.statusText,
					headers: [...response.headers].filter(([name]) => name !== "set-cookie"),
					body: { base64: Buffer.from(await response.arrayBuffer()).toString("base64") },
				};
			}

			await response.body?.cancel();
			const next = httpAddress(location, address);
			if (next.origin !== address.origin) {
				headers.delete("authorization");
				headers.delete("proxy-authorization");
				headers.delete("host");
			}
			if (
				(response.status === 303 && method !== "HEAD") ||
				((response.status === 301 || response.status === 302) && method === "POST")
			) {
				method = "GET";
				body = undefined;
				for (const name of requestBodyHeaders) headers.delete(name);
			}
			address = next;
		}
		throw new Error("The desktop request exceeded the redirect limit");
	};
}

module.exports = { createFetch };
