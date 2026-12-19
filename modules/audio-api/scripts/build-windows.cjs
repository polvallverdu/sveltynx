#!/usr/bin/env node
// Builds the engine for the Windows desktop host into windows/sveltynx-audio-api.lib, with MSVC's cl.exe
// and lib.exe alone (no CMake). The sources and flags are build-macos.sh's, but the platform layer is
// Windows': what plays is cpp/sveltynx/windows/WasapiAudioPlayer.cpp, on a shared-mode WASAPI stream of
// its own. Off Apple and Android, the engine's OS decoder, encoder, remuxer and file paths compile out
// (decoding/OSDecoding.h and its kin), so nothing of iOS's platform layer is needed: miniaudio decodes.
// The objects are kept in cpp/build-windows, so a second build only compiles what changed.
//
//   node scripts/build-windows.cjs [--clean]
//
// Or from Node: require("./build-windows.cjs").buildEngine() builds it and returns the library's path.
//
// Runs from any shell: without cl.exe's variables (vcvars64.bat) it finds Visual Studio with vswhere.
// JOBS sets how many compile at once.
const { execFileSync, spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const here = path.resolve(__dirname, "..");
const cpp = path.join(here, "cpp");
const out = path.join(cpp, "build-windows");
const library = path.join(here, "windows", "sveltynx-audio-api.lib");
const jobs = Number(process.env.JOBS) || os.availableParallelism?.() || os.cpus().length;

let environment;

/** The variables vcvars64.bat sets, so cl.exe and lib.exe find their headers and libraries. */
function msvcEnvironment() {
	if (environment) return environment;
	if (process.env.VCINSTALLDIR && process.env.INCLUDE) {
		environment = process.env;
		return environment;
	}
	const installer = path.join(
		process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)",
		"Microsoft Visual Studio",
		"Installer",
		"vswhere.exe",
	);
	if (!fs.existsSync(installer)) {
		throw new Error(
			"Building the audio engine needs Visual Studio Build Tools with the C++ workload (vswhere.exe was not found)",
		);
	}
	const found = execFileSync(
		installer,
		[
			"-latest",
			"-products",
			"*",
			"-requires",
			"Microsoft.VisualStudio.Component.VC.Tools.x86.x64",
			"-property",
			"installationPath",
		],
		{ encoding: "utf8" },
	).trim();
	const vcvars = found && path.join(found, "VC", "Auxiliary", "Build", "vcvars64.bat");
	if (!vcvars || !fs.existsSync(vcvars)) {
		throw new Error("Visual Studio was found without the C++ x64 build tools (vcvars64.bat)");
	}
	const output = execFileSync("cmd.exe", ["/d", "/s", "/c", `""${vcvars}" >nul && set"`], {
		encoding: "utf8",
		windowsVerbatimArguments: true,
		env: {
			...process.env,
			PATH: `${path.dirname(installer)};${process.env.PATH ?? process.env.Path ?? ""}`,
		},
	});
	environment = {};
	for (const line of output.split(/\r?\n/)) {
		const at = line.indexOf("=");
		if (at > 0) environment[line.slice(0, at)] = line.slice(at + 1);
	}
	return environment;
}

const common = [
	"/nologo",
	"/MD",
	"/utf-8",
	"/bigobj",
	"/Gy",
	"/Gw",
	"/Oy-",
	"/W0",
	"/DNDEBUG",
	"/DNOMINMAX",
	"/DWIN32_LEAN_AND_MEAN",
	"/D_USE_MATH_DEFINES",
	"/D_CRT_SECURE_NO_WARNINGS",
	"/DHAVE_X86_SSE2=1",
	"/DRN_AUDIO_API_STATIC_EXTERNAL_LIBS_DISABLED=1",
	"/DRN_AUDIO_API_AUDIO_RECORDER_DISABLED=1",
	"/DMA_NO_LIBOPUS=1",
	"/DMA_NO_LIBVORBIS=1",
	`/I${path.join(cpp, "sveltynx", "shim")}`,
	`/I${path.join(cpp, "engine")}`,
	`/I${path.join(cpp, "ios")}`,
	`/I${path.join(cpp, "jsi")}`,
	`/I${cpp}`,
];
// /Zc:__cplusplus so headers see C++20; /permissive- for the standard's two-phase lookup.
const cxx = ["/std:c++20", "/EHsc", "/GR", "/permissive-", "/Zc:__cplusplus", "/Zc:preprocessor"];
const c = ["/std:c17"];

function walk(folder, test, into = []) {
	for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
		const file = path.join(folder, entry.name);
		if (entry.isDirectory()) walk(file, test, into);
		else if (test(file)) into.push(file);
	}
	return into;
}

function sources() {
	const engine = walk(path.join(cpp, "engine", "audioapi"), (file) =>
		/\.(cpp|c)$/.test(file),
	).filter(
		(file) =>
			!/(FfmpegDecoder|AudioRecorderHostObject|AudioThreadGuard)\.cpp$/.test(file) &&
			!/miniaudio_lib(opus|vorbis)\.c$/.test(file),
	);
	const ours = [
		path.join(cpp, "sveltynx", "Bridge.cpp"),
		path.join(cpp, "sveltynx", "Runtime.cpp"),
		...walk(path.join(cpp, "sveltynx", "nodes"), (file) => file.endsWith(".cpp")),
		...walk(path.join(cpp, "sveltynx", "windows"), (file) => file.endsWith(".cpp")),
	];
	return [...engine, path.join(cpp, "jsi", "jsi", "jsi.cpp"), ...ours].sort();
}

/** The optimization the macOS build gives the file. */
function optimization(relative) {
	const unix = relative.replaceAll("\\", "/");
	if (
		/^engine\/audioapi\/dsp\//.test(unix) ||
		unix === "engine/audioapi/utils/MiniaudioImplementation.cpp" ||
		unix === "sveltynx/nodes/DynamicsCompressorNode.cpp"
	) {
		return ["/O2", "/Ob3"];
	}
	if (
		/^engine\/audioapi\/(HostObjects|encoding|events|jsi)\//.test(unix) ||
		[
			"jsi/jsi/jsi.cpp",
			"sveltynx/Bridge.cpp",
			"sveltynx/Runtime.cpp",
			"sveltynx/nodes/DynamicsCompressorNodeHostObject.cpp",
			"sveltynx/nodes/ProcessorNode.cpp",
		].includes(unix)
	) {
		return ["/O1"];
	}
	return ["/O2"];
}

function run(command, args) {
	return new Promise((resolve, reject) => {
		const child = spawn(command, args, {
			env: msvcEnvironment(),
			stdio: ["ignore", "pipe", "pipe"],
		});
		let text = "";
		child.stdout.on("data", (chunk) => {
			text += chunk;
		});
		child.stderr.on("data", (chunk) => {
			text += chunk;
		});
		child.on("error", reject);
		child.on("exit", (code) => {
			if (code === 0) return resolve(text);
			reject(
				Object.assign(new Error(`${command} failed with exit code ${code}`), { output: text }),
			);
		});
	});
}

const modified = (file) => fs.statSync(file).mtimeMs;

async function main({ clean = false } = {}) {
	if (process.platform !== "win32") throw new Error("build-windows.cjs builds on Windows");
	if (clean) {
		fs.rmSync(out, { recursive: true, force: true });
		fs.rmSync(library, { force: true });
	}
	fs.mkdirSync(path.join(out, "obj"), { recursive: true });
	fs.mkdirSync(path.dirname(library), { recursive: true });

	// The objects follow the flags: other flags, other objects.
	const key = crypto
		.createHash("sha1")
		.update([...common, ...cxx, ...c].join("\n"))
		.digest("hex")
		.slice(0, 12);
	const obj = path.join(out, "obj", key);

	const list = sources();
	const listFile = path.join(out, "sources");
	const listed = list.join("\n") + "\n";
	// Kept as it was when nothing changed, so that it says when the list did.
	if (!fs.existsSync(listFile) || fs.readFileSync(listFile, "utf8") !== listed)
		fs.writeFileSync(listFile, listed);

	// Rebuilt when a source, one of our headers, or this script is newer than its object.
	const newest = Math.max(
		modified(__filename),
		...walk(path.join(cpp, "sveltynx"), (file) => /\.(h|hpp)$/.test(file)).map(modified),
	);

	const start = Date.now();
	const objects = list.map((source) =>
		path.join(obj, path.relative(cpp, source).replace(/\.(cpp|c)$/, ".obj")),
	);
	const pending = list
		.map((source, index) => ({ source, object: objects[index] }))
		.filter(
			({ source, object }) =>
				!fs.existsSync(object) || modified(object) < modified(source) || modified(object) < newest,
		);

	let failed = 0;
	let next = 0;
	const worker = async () => {
		while (next < pending.length) {
			const { source, object } = pending[next++];
			const relative = path.relative(cpp, source);
			fs.mkdirSync(path.dirname(object), { recursive: true });
			const language = source.endsWith(".c") ? ["/TC", ...c] : ["/TP", ...cxx];
			try {
				await run("cl.exe", [
					...common,
					...language,
					...optimization(relative),
					"/c",
					source,
					`/Fo${object}`,
				]);
				console.log(`  ${relative}`);
			} catch (error) {
				failed++;
				fs.rmSync(object, { force: true });
				console.error(`  ${relative} failed\n${error.output ?? error.message}`);
			}
		}
	};
	if (pending.length) msvcEnvironment();
	await Promise.all(Array.from({ length: Math.min(jobs, pending.length) }, worker));
	if (failed) throw new Error(`${failed} of the audio engine's sources did not compile`);

	// Made again when an object or the list changed, or when the last one was for other flags.
	const keyFile = path.join(out, "library-key");
	const stale =
		!fs.existsSync(library) ||
		objects.some((object) => modified(object) > modified(library)) ||
		modified(listFile) > modified(library) ||
		(fs.existsSync(keyFile) ? fs.readFileSync(keyFile, "utf8").trim() : "") !== key;
	if (stale) {
		fs.rmSync(library, { force: true });
		// A response file: the command line would be longer than Windows takes.
		const response = path.join(out, "lib.rsp");
		fs.writeFileSync(response, objects.map((object) => `"${object}"`).join("\n"));
		await run("lib.exe", ["/nologo", `/OUT:${library}`, `@${response}`]);
		fs.writeFileSync(keyFile, `${key}\n`);
	}
	console.log(
		`Built ${path.basename(library)} for x64 in ${Math.round((Date.now() - start) / 1000)}s`,
	);
	return library;
}

module.exports = { buildEngine: main, library, msvcEnvironment };

if (require.main === module) {
	main({ clean: process.argv.includes("--clean") }).catch((error) => {
		console.error(error.message);
		process.exit(1);
	});
}
