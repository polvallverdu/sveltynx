// Builds the Windows host's controls.node with MSVC. The addon links against lynxtron.dll's import
// library, which exports both N-API and the Lynx C API, so it loads only inside Lynxtron.
const { execFileSync, spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const sources = [
	"overlay.cc",
	"xaml.cc",
	"controls.cc",
	"window.cc",
	"system.cc",
	"sync.cc",
	"module.cc",
];

// The Windows App SDK 1.8 pieces the controls compile against. The app needs the matching runtime
// (winget install Microsoft.WindowsAppRuntime.1.8); Microsoft.WindowsAppRuntime.Bootstrap.dll ships
// next to controls.node and finds it.
const packages = {
	base: ["Microsoft.WindowsAppSDK.Base", "1.8.251216001"],
	foundation: ["Microsoft.WindowsAppSDK.Foundation", "1.8.260803002"],
	interactiveexperiences: ["Microsoft.WindowsAppSDK.InteractiveExperiences", "1.8.260708001"],
	winui: ["Microsoft.WindowsAppSDK.WinUI", "1.8.260803003"],
	runtime: ["Microsoft.WindowsAppSDK.Runtime", "1.8.260921001"],
	webview2: ["Microsoft.Web.WebView2", "1.0.3179.45"],
};
const libraries = [
	"user32.lib",
	"gdi32.lib",
	"comctl32.lib",
	"comdlg32.lib",
	"uxtheme.lib",
	"dwmapi.lib",
	"shell32.lib",
	"ole32.lib",
	"advapi32.lib",
	"credui.lib",
	"bcrypt.lib",
	"ncrypt.lib",
	"crypt32.lib",
	"powrprof.lib",
	"shlwapi.lib",
	"windowsapp.lib",
	"winhttp.lib",
	"ws2_32.lib",
	"iphlpapi.lib",
	"winbio.lib",
	"rpcrt4.lib",
];

let environment;

/** The variables vcvars64.bat sets, so cl.exe and link.exe find their headers and libraries. */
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
			"Building the Windows controls needs Visual Studio Build Tools with the C++ workload (vswhere.exe was not found)",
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
		// vcvars64.bat calls vswhere.exe itself.
		env: {
			...process.env,
			PATH: `${path.dirname(installer)};${process.env.PATH ?? process.env.Path ?? ""}`,
		},
	});
	environment = { ...process.env };
	for (const line of output.split(/\r?\n/)) {
		const at = line.indexOf("=");
		if (at > 0) environment[line.slice(0, at)] = line.slice(at + 1);
	}
	return environment;
}

function run(command, args, cwd) {
	return new Promise((resolve, reject) => {
		const child = spawn(command, args, { cwd, env: msvcEnvironment(), stdio: "inherit" });
		child.on("error", reject);
		child.on("exit", (code) =>
			code === 0 ? resolve() : reject(new Error(`${command} failed with exit code ${code}`)),
		);
	});
}

function sdkCache() {
	const base =
		process.env.LOCALAPPDATA ?? path.join(require("node:os").homedir(), "AppData", "Local");
	return path.join(base, "sveltynx", `windowsappsdk-${packages.runtime[1]}`);
}

/** Downloads and unpacks the pinned NuGet packages, then generates the C++/WinRT projection once. */
async function windowsAppSdk() {
	const root = sdkCache();
	const done = path.join(root, ".ready");
	if (fs.existsSync(done)) return root;
	fs.mkdirSync(root, { recursive: true });
	for (const [folder, [id, version]] of Object.entries(packages)) {
		const target = path.join(root, folder);
		if (fs.existsSync(target)) continue;
		const name = id.toLowerCase();
		const url = `https://api.nuget.org/v3-flatcontainer/${name}/${version}/${name}.${version}.nupkg`;
		console.log(`Downloading ${id} ${version}`);
		const response = await fetch(url);
		if (!response.ok) throw new Error(`Could not download ${url}: ${response.status}`);
		const archive = path.join(root, `${folder}.zip`);
		fs.writeFileSync(archive, Buffer.from(await response.arrayBuffer()));
		const partial = `${target}.partial`;
		fs.rmSync(partial, { recursive: true, force: true });
		fs.mkdirSync(partial);
		// Windows' bsdtar reads zip archives.
		execFileSync(path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe"), [
			"-xf",
			archive,
			"-C",
			partial,
		]);
		fs.renameSync(partial, target);
		fs.rmSync(archive);
	}
	const env = msvcEnvironment();
	const bin = env.WindowsSdkVerBinPath;
	const cppwinrt = bin && path.join(bin, "x64", "cppwinrt.exe");
	if (!cppwinrt || !fs.existsSync(cppwinrt)) {
		throw new Error("Building the Windows controls needs a Windows 10/11 SDK with cppwinrt.exe");
	}
	const winmds = (folder) =>
		fs
			.readdirSync(folder)
			.filter((file) => file.endsWith(".winmd"))
			.map((file) => path.join(folder, file));
	const inputs = [
		...winmds(path.join(root, "winui", "metadata")),
		...winmds(path.join(root, "interactiveexperiences", "metadata", "10.0.18362.0")),
		...winmds(path.join(root, "foundation", "metadata")),
		path.join(root, "webview2", "lib", "Microsoft.Web.WebView2.Core.winmd"),
	];
	const generated = path.join(root, "gen");
	fs.rmSync(generated, { recursive: true, force: true });
	console.log("Generating the C++/WinRT projection of WinUI 3");
	execFileSync(
		cppwinrt,
		[...inputs.flatMap((file) => ["-in", file]), "-ref", "sdk", "-out", generated],
		{
			env,
			stdio: "inherit",
		},
	);
	fs.writeFileSync(done, "");
	return root;
}

/** Compiles the controls into `output` and returns it. `include` holds lynx/registration.h. */
async function buildWindowsControls({ include, importLibrary, output }) {
	const objects = path.join(path.dirname(output), "obj");
	fs.mkdirSync(objects, { recursive: true });
	const sdk = await windowsAppSdk();
	await run(
		"cl.exe",
		[
			"/nologo",
			"/std:c++20",
			"/EHsc",
			"/O2",
			"/MD",
			"/LD",
			"/utf-8",
			"/bigobj",
			"/W3",
			"/DUNICODE",
			"/D_UNICODE",
			"/D_SILENCE_ALL_CXX17_DEPRECATION_WARNINGS",
			"/DNAPI_VERSION=8",
			`/I${include}`,
			`/I${path.join(sdk, "gen")}`,
			`/I${path.join(sdk, "foundation", "include")}`,
			`/I${path.join(sdk, "runtime", "include")}`,
			`/I${path.join(sdk, "interactiveexperiences", "include")}`,
			...sources.map((file) => path.join(__dirname, file)),
			`/Fo${objects}\\`,
			`/Fe${output}`,
			"/link",
			importLibrary,
			path.join(
				sdk,
				"foundation",
				"lib",
				"native",
				"x64",
				"Microsoft.WindowsAppRuntime.Bootstrap.lib",
			),
			...libraries,
		],
		path.dirname(output),
	);
	fs.copyFileSync(
		path.join(
			sdk,
			"foundation",
			"runtimes",
			"win-x64",
			"native",
			"Microsoft.WindowsAppRuntime.Bootstrap.dll",
		),
		path.join(path.dirname(output), "Microsoft.WindowsAppRuntime.Bootstrap.dll"),
	);
	return output;
}

module.exports = { buildWindowsControls, msvcEnvironment };
