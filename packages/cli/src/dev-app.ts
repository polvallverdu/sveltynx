import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { renderUnicodeCompact } from "uqr";
import type { ResolvedConfig } from "./config.js";
import { findModules } from "./modules.js";
import { PHONE_PORTS, type Ports } from "./ports.js";

/** Interfaces that lead to a virtual machine, a container or a VPN, not to the phone's Wi-Fi. */
const VIRTUAL =
	/^(docker|br-|veth|virbr|vboxnet|vmnet|utun|tun|tap|wg|zt|tailscale|llw|awdl|bridge)/;

const isPrivate = (address: string) =>
	/^10\./.test(address) ||
	/^192\.168\./.test(address) ||
	/^172\.(1[6-9]|2\d|3[01])\./.test(address);

/**
 * The address a phone on the same network reaches this computer at: the first private IPv4 one of
 * an interface that is not virtual.
 */
export function lanAddress(
	interfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]> = os.networkInterfaces(),
): string | undefined {
	const found = Object.entries(interfaces).flatMap(([name, list]) =>
		VIRTUAL.test(name)
			? []
			: (list ?? [])
					.filter(({ family, internal }) => family === "IPv4" && !internal)
					.map(({ address }) => address),
	);
	return found.find(isPrivate) ?? found[0];
}

/** What the phone's camera app or the launcher's scanner opens. Android gives it only to the app with that id. */
export const devLink = (id: string, bundle: string) =>
	`sveltynx-dev://${id}/?url=${encodeURIComponent(bundle)}`;

const versionOf = (folder: string) =>
	String(JSON.parse(fs.readFileSync(path.join(folder, "package.json"), "utf8")).version ?? "");

/**
 * The packages with native code, and their versions, for each platform. The app is built with one
 * list and the development server sends the other, so the app can say what it lacks.
 */
export function nativePackages(root: string): Record<"android" | "ios", Record<string, string>> {
	const require = createRequire(import.meta.url);
	const shell = (name: string) => {
		try {
			return versionOf(path.dirname(require.resolve(`${name}/package.json`)));
		} catch {
			return "";
		}
	};
	const result = {
		android: { "@sveltynx/android": shell("@sveltynx/android") } as Record<string, string>,
		ios: { "@sveltynx/ios": shell("@sveltynx/ios") } as Record<string, string>,
	};
	for (const { name, folder, manifest } of findModules(root)) {
		if (manifest.android) result.android[name] = versionOf(folder);
		if (manifest.ios) result.ios[name] = versionOf(folder);
	}
	return result;
}

/** The list as the app keeps it: `name@version`, by commas. */
export const packageList = (packages: Record<string, string>) =>
	Object.entries(packages)
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([name, version]) => `${name}@${version}`)
		.join(",");

/** What `/__sveltynx/manifest` answers. The phone takes the website's address from the one it used. */
export function devManifest(root: string, config: ResolvedConfig, ports: Ports | undefined) {
	return {
		name: config.name,
		id: config.id,
		web: ports?.web ?? PHONE_PORTS.web,
		native: ports?.native ?? PHONE_PORTS.native,
		packages: nativePackages(root),
	};
}

/** What `sveltynx dev` prints once its servers listen. */
export function describeDev(id: string, ports: Ports, host: string | undefined): string {
	const usb = `http://localhost:${ports.native}`;
	const lines: string[] = [""];
	if (host) {
		const bundle = `http://${host}:${ports.native}`;
		lines.push("  Scan it with the phone's camera, or in the development app:", "");
		lines.push(
			...renderUnicodeCompact(devLink(id, bundle), { border: 2 })
				.split("\n")
				.map((line) => `  ${line}`),
		);
		lines.push("", `  Wi-Fi     ${bundle}`);
	}
	lines.push(
		`  USB       ${usb}, through adb reverse`,
		`  Website   http://localhost:${ports.web}`,
		"",
		`  Menu: shake the phone, press with three fingers, or "adb shell input keyevent 82"`,
		"",
	);
	return lines.join("\n");
}
