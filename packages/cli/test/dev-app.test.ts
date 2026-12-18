import { expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describeDev, devLink, lanAddress, nativePackages, packageList } from "../src/dev-app.ts";

const entry = (address: string, internal = false) =>
	({ address, family: "IPv4", internal }) as os.NetworkInterfaceInfo;

test("the Wi-Fi's address is found, and Docker's and VPNs' are left out", () => {
	expect(
		lanAddress({
			lo: [entry("127.0.0.1", true)],
			docker0: [entry("172.17.0.1")],
			utun3: [entry("10.8.0.2")],
			wlan0: [entry("192.168.1.20")],
		}),
	).toBe("192.168.1.20");
	expect(lanAddress({ eth0: [entry("203.0.113.5")], en0: [entry("10.0.0.7")] })).toBe("10.0.0.7");
	expect(lanAddress({ lo: [entry("127.0.0.1", true)] })).toBeUndefined();
});

test("the link holds the bundle's address for the app with that id", () => {
	const link = devLink("com.example.app", "http://192.168.1.20:8091");
	expect(link).toBe("sveltynx-dev://com.example.app/?url=http%3A%2F%2F192.168.1.20%3A8091");
	expect(new URL(link).searchParams.get("url")).toBe("http://192.168.1.20:8091");
	expect(new URL(link).host).toBe("com.example.app");
});

test("the packages are listed by name, with their versions", () => {
	expect(packageList({ "@sveltynx/camera": "0.2.0", "@sveltynx/android": "0.1.0" })).toBe(
		"@sveltynx/android@0.1.0,@sveltynx/camera@0.2.0",
	);
});

test("an app's native packages are found for each platform", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-dev-app-"));
	const write = (file: string, json: unknown) => {
		fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
		fs.writeFileSync(path.join(root, file), JSON.stringify(json));
	};
	write("package.json", { name: "app", dependencies: { "@x/both": "*", "@x/android-only": "*" } });
	write("node_modules/@x/both/package.json", {
		name: "@x/both",
		version: "1.2.3",
		sveltynx: { android: "android", ios: { path: "ios" } },
	});
	write("node_modules/@x/android-only/package.json", {
		name: "@x/android-only",
		version: "0.0.1",
		sveltynx: { android: "android" },
	});
	const found = nativePackages(root);
	expect(found.android["@x/both"]).toBe("1.2.3");
	expect(found.android["@x/android-only"]).toBe("0.0.1");
	expect(found.ios["@x/both"]).toBe("1.2.3");
	expect(found.ios["@x/android-only"]).toBeUndefined();
	expect(found.android["@sveltynx/android"]).toMatch(/^\d/);
	fs.rmSync(root, { recursive: true });
});

test("dev prints a QR code only when there is an address for the Wi-Fi", () => {
	const ports = { web: 5174, native: 8091 };
	const both = describeDev("com.example.app", ports, "192.168.1.20");
	expect(both).toContain("Wi-Fi     http://192.168.1.20:8091");
	expect(both).toContain("USB       http://localhost:8091");
	expect(both).toMatch(/[▀▄█]/);
	const usb = describeDev("com.example.app", ports, undefined);
	expect(usb).not.toContain("Wi-Fi");
	expect(usb).not.toMatch(/[▀▄█]/);
});
