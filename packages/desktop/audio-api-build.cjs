// Builds audio-api.node for the desktop host: macos/audio-api.mm linked with @sveltynx/audio-api's engine
// (its macos/libsveltynx-audio-api.a). In a checkout of the package the engine is built first, by its
// scripts/build-macos.sh, which compiles only what changed.
//
// On Windows: windows/audio-api.cc linked with the engine's windows/sveltynx-audio-api.lib, which its
// scripts/build-windows.cjs builds the same way, and with lynxtron.dll's import library for N-API.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

function run(command, args) {
	return new Promise((resolve, reject) => {
		const child = spawn(command, args, { stdio: "inherit" });
		child.on("error", reject);
		child.on("exit", (code) =>
			code === 0 ? resolve() : reject(new Error(`${path.basename(args[0] ?? command)} failed`)),
		);
	});
}

const modified = (file) => fs.statSync(file).mtimeMs;

/**
 * @param {{ module: string, output: string, include: string, importLibrary?: string }} options `module`
 * is @sveltynx/audio-api's folder, `include` one with Node-API's node_api.h. On Windows,
 * `importLibrary` is lynxtron.dll's import library (@lynx-js/lynxtron/native-paths' importLibraryPath).
 * @returns {Promise<string | undefined>} The addon, or nothing when the package has no engine for this
 * platform.
 */
async function buildAudioApi(options) {
	return process.platform === "win32" ? buildWindowsAudioApi(options) : buildMacAudioApi(options);
}

async function buildMacAudioApi({ module, output, include }) {
	const script = path.join(module, "scripts", "build-macos.sh");
	if (fs.existsSync(script)) await run("bash", [script]);
	const library = path.join(module, "macos", "libsveltynx-audio-api.a");
	if (!fs.existsSync(library)) return undefined;
	const source = path.join(__dirname, "macos", "audio-api.mm");
	if (
		fs.existsSync(output) &&
		[library, source, __filename].every((file) => modified(file) < modified(output))
	) {
		return output;
	}
	const archs = await new Promise((resolve, reject) => {
		const child = spawn("xcrun", ["lipo", "-archs", library]);
		let text = "";
		child.stdout.on("data", (chunk) => {
			text += chunk;
		});
		child.on("error", reject);
		child.on("exit", (code) =>
			code === 0 ? resolve(text.trim().split(/\s+/)) : reject(new Error("lipo failed")),
		);
	});
	await run("xcrun", [
		"clang++",
		"-std=c++20",
		"-O2",
		"-fvisibility=hidden",
		"-mmacosx-version-min=13.0",
		...archs.flatMap((arch) => ["-arch", arch]),
		"-bundle",
		"-undefined",
		"dynamic_lookup",
		"-I",
		include,
		"-I",
		path.join(module, "cpp", "sveltynx", "macos"),
		source,
		library,
		"-framework",
		"Foundation",
		"-framework",
		"AVFoundation",
		"-framework",
		"AudioToolbox",
		"-framework",
		"CoreAudio",
		"-framework",
		"CoreMedia",
		"-framework",
		"Accelerate",
		"-Wl,-dead_strip",
		"-o",
		output,
	]);
	return output;
}

async function buildWindowsAudioApi({ module, output, include, importLibrary }) {
	if (!importLibrary)
		throw new Error("Building audio-api.node on Windows needs lynxtron.dll's import library");
	const script = path.join(module, "scripts", "build-windows.cjs");
	// The engine's script builds the library and knows where MSVC is; a package without it is prebuilt.
	const engine = fs.existsSync(script) ? require(script) : undefined;
	if (engine) await engine.buildEngine();
	const library = path.join(module, "windows", "sveltynx-audio-api.lib");
	if (!fs.existsSync(library)) return undefined;
	const source = path.join(__dirname, "windows", "audio-api.cc");
	if (
		fs.existsSync(output) &&
		[library, source, importLibrary, __filename].every((file) => modified(file) < modified(output))
	) {
		return output;
	}
	const { msvcEnvironment } = engine ?? require(path.join(__dirname, "windows", "build.cjs"));
	const objects = path.join(path.dirname(output), "obj", "audio-api");
	fs.mkdirSync(objects, { recursive: true });
	await new Promise((resolve, reject) => {
		const child = spawn(
			"cl.exe",
			[
				"/nologo",
				"/std:c++20",
				"/EHsc",
				"/O2",
				"/MD",
				"/LD",
				"/utf-8",
				"/W3",
				"/DNAPI_VERSION=8",
				`/I${include}`,
				`/I${path.join(module, "cpp", "sveltynx", "windows")}`,
				source,
				`/Fo${objects}\\`,
				`/Fe${output}`,
				"/link",
				"/OPT:REF",
				"/OPT:ICF",
				`/IMPLIB:${path.join(objects, "audio-api.lib")}`,
				library,
				importLibrary,
				// N-API binds when the addon loads, to lynxtron.dll or node.exe (audio-api.cc's hook).
				"delayimp.lib",
				"/DELAYLOAD:lynxtron.dll",
				"ole32.lib",
				"avrt.lib",
				"user32.lib",
			],
			{ cwd: objects, env: msvcEnvironment(), stdio: "inherit" },
		);
		child.on("error", reject);
		child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error("cl.exe failed"))));
	});
	return output;
}

module.exports = { buildAudioApi };
