// Builds audio-api.node for the desktop host: macos/audio-api.mm linked with @sveltynx/audio-api's engine
// (its macos/libsveltynx-audio-api.a). In a checkout of the package the engine is built first, by its
// scripts/build-macos.sh, which compiles only what changed.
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
 * @param {{ module: string, output: string, include: string }} options `module` is @sveltynx/audio-api's
 * folder, `include` one with Node-API's node_api.h.
 * @returns {Promise<string | undefined>} The addon, or nothing when the package has no engine for macOS.
 */
async function buildAudioApi({ module, output, include }) {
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

module.exports = { buildAudioApi };
