import { describe, expect, test } from "bun:test";
import {
	listenedEvents,
	messageScript,
	originOfUrl,
	PRIVATE_ORIGIN,
	passesWhitelist,
	settingsOf,
	sourceOrigin,
	trustedOrigins,
	whitelistPatterns,
} from "../src/rules.ts";

describe("origins", () => {
	test("an address has the origin a phone sees", () => {
		expect(originOfUrl("https://example.com:8443/a/b?c#d")).toBe("https://example.com:8443");
		expect(originOfUrl("about:blank")).toBe("about:blank");
		expect(originOfUrl("tel:+34600000000")).toBe("tel:+34600000000");
		expect(originOfUrl("not an address")).toBe("");
	});

	test("the default whitelist lets the web in and keeps other schemes out", () => {
		const list = ["http://*", "https://*", "about:*"];
		expect(passesWhitelist("https://example.com/page", list)).toBe(true);
		expect(passesWhitelist("about:blank", list)).toBe(true);
		expect(passesWhitelist("tel:123", list)).toBe(false);
		expect(passesWhitelist("intent://scan/#Intent;end", list)).toBe(false);
		expect(passesWhitelist("file:///etc/hosts", list)).toBe(false);
	});

	test("a dot in a pattern is a dot", () => {
		const [pattern] = whitelistPatterns(["https://a.example.com"]);
		expect(new RegExp(pattern ?? "").test("https://a.example.com")).toBe(true);
		expect(new RegExp(pattern ?? "").test("https://aXexample.com")).toBe(false);
	});

	test("only the loaded page may talk to the app", () => {
		expect(sourceOrigin({ uri: "https://example.com/app?x=1" })).toBe("https://example.com");
		expect(sourceOrigin({ html: "<p>hi</p>" })).toBe(PRIVATE_ORIGIN);
		expect(sourceOrigin({ html: "<p>hi</p>", baseUrl: "https://my.site/x/" })).toBe(
			"https://my.site",
		);
		expect(sourceOrigin({ uri: "file:///sdcard/a.html" })).toBeNull();
		expect(sourceOrigin(undefined)).toBeNull();
	});

	test("more origins are added once, and only web ones", () => {
		expect(
			trustedOrigins({ uri: "https://example.com/" }, [
				"https://example.com/other",
				"https://login.example.com",
				"javascript:alert(1)",
			]),
		).toEqual(["https://example.com", "https://login.example.com"]);
	});
});

describe("settings", () => {
	test("React Native's defaults, and no file access", () => {
		const settings = settingsOf({ source: { uri: "https://example.com" } });
		expect(settings.allowFileAccess).toBe(false);
		expect(settings.javaScriptEnabled).toBe(true);
		expect(settings.sharedCookiesEnabled).toBe(false);
		expect(settings.thirdPartyCookiesEnabled).toBe(true);
		expect(settings.incognito).toBe(false);
		expect(settings.origins).toEqual(["https://example.com"]);
		expect(settings.whitelist).toHaveLength(3);
	});

	test("only listened events cross", () => {
		expect(listenedEvents({})).toBe("");
		expect(listenedEvents({ onmessage: () => {}, onshouldstartloadwithrequest: () => true })).toBe(
			"message,shouldstart",
		);
	});

	test("postMessage cannot break out of its string", () => {
		const script = messageScript('"));alert(1);("');
		let got: unknown;
		const window = {
			dispatchEvent: (event: { data: unknown }) => {
				got = event.data;
			},
		};
		class MessageEvent {
			data: unknown;
			constructor(_type: string, init: { data: unknown }) {
				this.data = init.data;
			}
		}
		new Function("window", "MessageEvent", script)(window, MessageEvent);
		expect(got).toBe('"));alert(1);("');
	});
});
