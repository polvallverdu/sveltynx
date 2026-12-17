import { expect, test } from "bun:test";
import { features, isAnswer } from "../src/popup.js";
import * as web from "../src/web.js";

test("takes only the address that the login had to come back to", () => {
	const session = { redirect: "https://cafe.example/auth", state: "abc" };
	const is = (address: string, skip?: boolean) => isAnswer(address, session, skip);
	expect(is("https://cafe.example/auth?code=1&state=abc")).toBe(true);
	expect(is("https://cafe.example/auth/?state=abc&code=1")).toBe(true);
	expect(is("https://cafe.example/auth#id_token=1&state=abc")).toBe(true);
	expect(is("https://cafe.example/auth?code=1&state=other")).toBe(false);
	expect(is("https://cafe.example/auth?code=1")).toBe(false);
	expect(is("https://cafe.example/authority?state=abc")).toBe(false);
	expect(is("https://evil.example/auth?state=abc")).toBe(false);
	expect(is("https://cafe.example/other?state=abc")).toBe(false);
	expect(is("https://cafe.example/other?state=abc", true)).toBe(true);
	expect(isAnswer("https://cafe.example/auth", { ...session, state: null })).toBe(true);
});

test("gives the window a size", () => {
	expect(features()).toContain("width=500,height=650");
	expect(features({ width: 300, popup: false })).toContain("popup=no");
	expect(features("width=300, noopener")).toContain("noopener=yes");
	expect(features("width=300")).toContain("width=300,height=650");
});

test("can be imported on the server, where nothing opens", async () => {
	expect(web.maybeCompleteAuthSession().type).toBe("failed");
	expect(web.openAuthSessionAsync("https://a.example")).rejects.toThrow("not on the server");
	expect(await web.getPendingAuthSessionResultAsync()).toBeNull();
});
