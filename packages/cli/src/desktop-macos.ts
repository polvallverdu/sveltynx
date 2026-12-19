import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { ResolvedConfig } from "./config.js";
import type { NativePackage } from "./modules.js";

type RuntimeManager = {
	ensureRuntime(options: {
		variant: string;
		customUrl?: string;
	}): Promise<{ executablePath: string }>;
};

function metadata(config: ResolvedConfig, modules: NativePackage[]) {
	const info = Object.assign(
		{},
		...modules.map(({ manifest }) => manifest.macos?.infoPlist ?? {}),
		config.media.recording ? { NSMicrophoneUsageDescription: config.media.recording } : {},
		config.macos.infoPlist,
		{
			CFBundleIdentifier: config.id,
			CFBundleName: config.name,
			CFBundleDisplayName: config.name,
			CFBundleShortVersionString: config.version,
			CFBundleVersion: String(config.build),
			...(config.macos.appStoreUrl && { SveltynxAppStoreUrl: config.macos.appStoreUrl }),
			...(config.icon && { CFBundleIconFile: "Sveltynx.icns" }),
		},
	) as Record<string, unknown>;
	for (const [key, value] of Object.entries(info)) {
		if (key.endsWith("UsageDescription") && typeof value === "string") {
			info[key] = value.replaceAll("$(PRODUCT_NAME)", () => config.name);
		}
	}
	return info;
}

function makeIcon(icon: string, stage: string, bundle: string) {
	const iconset = path.join(stage, "Sveltynx.iconset");
	fs.mkdirSync(iconset);
	for (const size of [16, 32, 128, 256, 512]) {
		for (const scale of [1, 2]) {
			const pixels = String(size * scale);
			const suffix = scale === 2 ? "@2x" : "";
			execFileSync("/usr/bin/sips", [
				"-s",
				"format",
				"png",
				"-z",
				pixels,
				pixels,
				icon,
				"--out",
				path.join(iconset, `icon_${size}x${size}${suffix}.png`),
			]);
		}
	}
	execFileSync("/usr/bin/iconutil", [
		"-c",
		"icns",
		"-o",
		path.join(bundle, "Contents", "Resources", "Sveltynx.icns"),
		iconset,
	]);
	fs.rmSync(iconset, { recursive: true });
}

/** Gives each local app its own identity without editing the installed Lynxtron runtime. */
export async function prepareMacRuntime(
	fromApp: NodeJS.Require,
	desktop: string,
	config: ResolvedConfig,
	modules: NativePackage[],
	defaultVariant = "devtool",
) {
	const manager = pathToFileURL(fromApp.resolve("@lynx-js/lynxtron/runtime-manager"));
	const { ensureRuntime } = (await import(manager.href)) as RuntimeManager;
	const { executablePath } = await ensureRuntime({
		variant: process.env.LYNXTRON_RUNTIME_VARIANT ?? defaultVariant,
		customUrl: process.env.LYNXTRON_BINARY_URL || process.env.npm_config_custom_lynxtron_binary_url,
	});
	const original = path.dirname(path.dirname(path.dirname(executablePath)));
	const relativeExecutable = path.relative(original, executablePath);
	if (!original.endsWith(".app") || !relativeExecutable.startsWith("Contents/MacOS/")) {
		throw new Error("Lynxtron did not provide a macOS application bundle");
	}

	const sourcePlist = path.join(original, "Contents", "Info.plist");
	const originalInfo = execFileSync("/usr/bin/plutil", [
		"-convert",
		"json",
		"-o",
		"-",
		sourcePlist,
	]);
	const info = JSON.stringify({
		...JSON.parse(originalInfo.toString("utf8")),
		...metadata(config, modules),
	});
	const stats = fs.statSync(executablePath);
	const fingerprint = createHash("sha256")
		.update(JSON.stringify([fs.realpathSync(original), stats.size, stats.mtimeMs, info]))
		.update(config.icon ? fs.readFileSync(config.icon) : "")
		.digest("hex")
		.slice(0, 20);
	const runtime = path.join(desktop, "runtime");
	const destination = path.join(runtime, fingerprint);
	const executable = path.join(destination, "Sveltynx.app", relativeExecutable);
	if (fs.existsSync(executable)) return executable;

	fs.mkdirSync(runtime, { recursive: true });
	const stage = fs.mkdtempSync(path.join(runtime, ".stage-"));
	const bundle = path.join(stage, "Sveltynx.app");
	try {
		execFileSync("/usr/bin/ditto", [original, bundle]);
		if (config.icon) makeIcon(config.icon, stage, bundle);
		execFileSync(
			"/usr/bin/plutil",
			["-convert", "xml1", "-o", path.join(bundle, "Contents", "Info.plist"), "-"],
			{ input: info },
		);
		// The downloaded framework may have an incomplete signature.
		signMacRuntime(bundle, true);
		try {
			fs.renameSync(stage, destination);
		} catch (error) {
			if (!fs.existsSync(executable)) throw error;
		}
		return executable;
	} finally {
		fs.rmSync(stage, { force: true, recursive: true });
	}
}

export function signMacRuntime(bundle: string, nested = false) {
	execFileSync("/usr/bin/codesign", [
		"--force",
		...(nested ? ["--deep"] : []),
		"--sign",
		"-",
		"--timestamp=none",
		"--preserve-metadata=entitlements,flags",
		bundle,
	]);
	execFileSync("/usr/bin/codesign", ["--verify", "--deep", "--strict", bundle]);
}
