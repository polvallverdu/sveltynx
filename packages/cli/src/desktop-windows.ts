import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

type RuntimeManager = {
	ensureRuntime(options: {
		variant: string;
		customUrl?: string;
	}): Promise<{ executablePath: string }>;
};

type NativePaths = { importLibraryPath: string };

type WindowsBuild = {
	buildWindowsControls(options: {
		include: string;
		importLibrary: string;
		output: string;
	}): Promise<string>;
};

/**
 * Builds the WinUI 3 controls and the Windows native modules into `desktop` with MSVC, and returns the
 * `controls` entry for the launcher. Undefined when the app does not depend on
 * @lynx-js/lynx-library-headers, as on macOS: the page then draws its own controls.
 */
export async function buildWindowsDesktop(
	fromApp: NodeJS.Require,
	host: string,
	desktop: string,
	headers: string | undefined,
) {
	// Bun skips Lynxtron's postinstall, so the runtime, which holds lynxtron.dll.lib, may not be there yet.
	const manager = pathToFileURL(fromApp.resolve("@lynx-js/lynxtron/runtime-manager"));
	const { ensureRuntime } = (await import(manager.href)) as RuntimeManager;
	const customUrl =
		process.env.LYNXTRON_BINARY_URL || process.env.npm_config_custom_lynxtron_binary_url;
	await ensureRuntime({ variant: "devtool", customUrl });
	if (process.env.LYNXTRON_RUNTIME_VARIANT && process.env.LYNXTRON_RUNTIME_VARIANT !== "devtool") {
		await ensureRuntime({ variant: process.env.LYNXTRON_RUNTIME_VARIANT, customUrl });
	}
	if (!headers) return undefined;
	// lynxtron.dll exports N-API and the Lynx C API; its import library is the same for every variant.
	const { importLibraryPath } = fromApp("@lynx-js/lynxtron/native-paths") as NativePaths;
	const { buildWindowsControls } = createRequire(import.meta.url)(
		path.join(host, "windows", "build.cjs"),
	) as WindowsBuild;
	await buildWindowsControls({
		include: headers,
		importLibrary: importLibraryPath,
		output: path.join(desktop, "controls.node"),
	});
	const controls = path.join(desktop, "controls.cjs");
	fs.copyFileSync(path.join(host, "windows", "controls.cjs"), controls);
	return controls;
}
