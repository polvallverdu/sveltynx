/// <reference lib="dom" />
import { NativeError } from "sveltynx/module";
import { DeviceType } from "./types.js";

export { DeviceType };

type Parsed = {
	vendor?: string;
	model?: string;
	type?: "mobile" | "tablet";
	arch?: string;
	osName?: string;
	osVersion?: string;
};

/** Reads what a browser says about itself, which is less than what a phone knows. */
function parse(ua: string): Parsed {
	const parsed: Parsed = {};
	if (/(x86_64|x64|win64|wow64|amd64)/i.test(ua)) parsed.arch = "amd64";
	else if (/(aarch64|arm64)/i.test(ua)) parsed.arch = "arm64";
	else if (/arm/i.test(ua)) parsed.arch = "arm";
	const apple = /(iPhone|iPad|iPod)[^)]*?OS ([\d_]+)/.exec(ua);
	const android = /Android ([\d.]+)/.exec(ua);
	const windows = /Windows NT ([\d.]+)/.exec(ua);
	const mac = /Mac OS X ([\d_.]+)/.exec(ua);
	if (apple) {
		parsed.osName = "iOS";
		parsed.osVersion = apple[2]?.replaceAll("_", ".");
		parsed.vendor = "Apple";
		parsed.model = apple[1];
		parsed.type = apple[1] === "iPad" ? "tablet" : "mobile";
	} else if (android) {
		parsed.osName = "Android";
		parsed.osVersion = android[1];
		parsed.type = /Mobile/.test(ua) ? "mobile" : "tablet";
		const model = /;\s*([^;)]+?)(?: Build\/[^;)]*)?\s*(?:;|\))/.exec(ua)?.[1];
		if (model && model !== "K" && !/^Android/.test(model)) parsed.model = model;
		if (/^SM-/.test(model ?? "")) parsed.vendor = "Samsung";
		else if (/^Pixel/.test(model ?? "")) parsed.vendor = "Google";
	} else if (windows) {
		parsed.osName = "Windows";
		parsed.osVersion = windows[1] === "10.0" ? "10" : windows[1];
	} else if (mac) {
		parsed.osName = "Mac OS";
		parsed.osVersion = mac[1]?.replaceAll("_", ".");
		parsed.vendor = "Apple";
		parsed.model = "Macintosh";
	} else if (/CrOS/.test(ua)) {
		parsed.osName = "Chromium OS";
	} else if (/Linux/.test(ua)) {
		parsed.osName = "Linux";
	}
	return parsed;
}

const parsed = parse(typeof navigator === "undefined" ? "" : navigator.userAgent);

const unavailable = (name: string) =>
	new NativeError(
		"ERR_UNAVAILABLE",
		`The method or property expo-device.${name} is not available on web, are you sure you've linked all the native dependencies properly?`,
	);

function type(): DeviceType {
	if (parsed.type === "mobile") return DeviceType.PHONE;
	if (parsed.type === "tablet") return DeviceType.TABLET;
	if (/(SMART-TV|SmartTV|GoogleTV|AppleTV|Tizen|Web0S)/i.test(navigator.userAgent)) {
		return DeviceType.TV;
	}
	return DeviceType.DESKTOP;
}

export const isDevice = true;
export const brand: string | null = null;
export const manufacturer: string | null = parsed.vendor ?? null;
export const modelId: string | null = null;
export const modelName: string | null = parsed.model ?? null;
export const designName: string | null = null;
export const productName: string | null = null;
export const deviceType: DeviceType | null = typeof navigator === "undefined" ? null : type();
export const deviceYearClass: number | null = null;
/** In bytes, from `navigator.deviceMemory`, which Chrome rounds down to a power of two. */
export const totalMemory: number | null =
	typeof navigator !== "undefined" && "deviceMemory" in navigator
		? Math.round((navigator as { deviceMemory: number }).deviceMemory * 1024 ** 3)
		: null;
export const supportedCpuArchitectures: string[] | null = parsed.arch ? [parsed.arch] : null;
export const osName: string | null = parsed.osName ?? "";
export const osVersion: string | null = parsed.osVersion ?? "";
export const osBuildId: string | null = null;
export const osInternalBuildId: string | null = null;
export const osBuildFingerprint: string | null = null;
export const platformApiLevel: number | null = null;
export const deviceName: string | null = null;

export async function getDeviceTypeAsync(): Promise<DeviceType> {
	return type();
}

export async function getUptimeAsync(): Promise<number> {
	throw unavailable("getUptimeAsync");
}

export async function getMaxMemoryAsync(): Promise<number> {
	throw unavailable("getMaxMemoryAsync");
}

export async function isRootedExperimentalAsync(): Promise<boolean> {
	return false;
}

export async function isSideLoadingEnabledAsync(): Promise<boolean> {
	throw unavailable("isSideLoadingEnabledAsync");
}

export async function getPlatformFeaturesAsync(): Promise<string[]> {
	return [];
}

export async function hasPlatformFeatureAsync(_feature: string): Promise<boolean> {
	return false;
}
