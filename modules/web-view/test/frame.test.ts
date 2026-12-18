import { describe, expect, test } from "bun:test";
import { htmlDocument } from "../src/frame.ts";

describe("htmlDocument", () => {
	test("scripts go after the doctype and <head>, so the page keeps standards mode", () => {
		const html = "<!doctype html><html><head><title>t</title></head><body>b</body></html>";
		const out = htmlDocument({ html }, { before: "window.early = 1" });
		expect(out.startsWith("<!doctype html><html><head><script>")).toBe(true);
		expect(out).toContain("window.early = 1");
		expect(out).toContain("ReactNativeWebView");
	});

	test("a fragment gets the scripts first", () => {
		const out = htmlDocument({ html: "<p>hi</p>" }, {});
		expect(out.startsWith("<script>")).toBe(true);
		expect(out.endsWith("<p>hi</p>")).toBe(true);
	});

	test("the script after load runs on load, at the end", () => {
		const out = htmlDocument({ html: "<p>hi</p>" }, { after: "done()" });
		expect(out.endsWith('<script>addEventListener("load",function(){\ndone()\n});</script>')).toBe(
			true,
		);
	});

	test("an injected script cannot close its own tag", () => {
		const out = htmlDocument({ html: "" }, { before: "'</script><img src=x>'" });
		expect(out).not.toContain("</script><img");
	});

	test("the base address is quoted", () => {
		const out = htmlDocument({ html: "", baseUrl: 'https://a.example/"><x' }, {});
		expect(out).toContain('<base href="https://a.example/&quot;><x">');
	});
});
