import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { signMacRuntime } from "./desktop-macos.js";
import { findPackageManifest } from "./modules.js";

export interface DesktopFiles {
	name: string;
	id: string;
	version: string;
	build: number;
	server: string;
	bundle: string;
	scheme: string;
	nativeModules: string;
	http: string;
	controls?: string;
	sqlite?: string;
	audioApi?: string;
	scanner: "apple" | false;
	frameProcessors?: { library: string; processors: Record<string, string> }[];
	backgroundPlayback: boolean;
	recording: boolean;
	notifications?: boolean;
	mailComposer?: boolean;
	link?: string;
}

function copyDependencies(
	manifest: string,
	output: string,
	parents: ReadonlySet<string> = new Set(),
): void {
	const from = createRequire(manifest);
	const { dependencies = {} } = JSON.parse(fs.readFileSync(manifest, "utf8")) as {
		dependencies?: Record<string, string>;
	};
	for (const name of Object.keys(dependencies)) {
		const source = findPackageManifest(from, name);
		if (!source) throw new Error(`The desktop host's dependency ${name} is not installed`);
		// A cyclic dependency can resolve its already-copied parent through Node's usual lookup.
		if (parents.has(source)) continue;
		const folder = path.join(output, "node_modules", name);
		fs.cpSync(path.dirname(source), folder, {
			recursive: true,
			dereference: true,
			filter: (entry) =>
				!path.basename(entry).startsWith(".") && path.basename(entry) !== "node_modules",
		});
		copyDependencies(source, folder, new Set([...parents, source]));
	}
}

function copyApp(app: string, source: DesktopFiles) {
	const host = path.dirname(source.nativeModules);
	const runtime = path.join(app, "host");
	fs.mkdirSync(runtime, { recursive: true });
	for (const entry of fs.readdirSync(host)) {
		if (entry.endsWith(".cjs") || entry === "LICENSE")
			fs.copyFileSync(path.join(host, entry), path.join(runtime, entry));
	}
	fs.mkdirSync(path.join(runtime, "sqlite"));
	fs.copyFileSync(
		path.join(host, "sqlite", "worker.cjs"),
		path.join(runtime, "sqlite", "worker.cjs"),
	);
	copyDependencies(path.join(host, "package.json"), runtime);

	const copyNativeFile = (file: string) => {
		const relative = path.join("native", path.basename(file));
		fs.mkdirSync(path.join(app, "native"), { recursive: true });
		fs.copyFileSync(file, path.join(app, relative));
		return relative;
	};
	fs.cpSync(path.dirname(source.bundle), path.join(app, "bundle"), { recursive: true });
	fs.copyFileSync(path.join(host, "launcher.cjs"), path.join(app, "main.cjs"));
	fs.copyFileSync(path.join(host, "preload.cjs"), path.join(app, "preload.cjs"));
	fs.writeFileSync(
		path.join(app, "package.json"),
		JSON.stringify({
			name: source.id,
			productName: source.name,
			version: source.version,
			main: "main.cjs",
		}),
	);
	fs.writeFileSync(
		path.join(app, "config.json"),
		JSON.stringify({
			...source,
			packaged: true,
			bundle: path.join("bundle", path.basename(source.bundle)),
			nativeModules: "host/native.cjs",
			http: "host/http.cjs",
			controls: source.controls && copyNativeFile(source.controls),
			sqlite: source.sqlite && copyNativeFile(source.sqlite),
			audioApi: source.audioApi && copyNativeFile(source.audioApi),
			frameProcessors: source.frameProcessors?.map(({ library, processors }) => ({
				library: copyNativeFile(library),
				processors,
			})),
		}),
	);
}

function registerScheme(bundle: string, source: DesktopFiles) {
	if (!/^[a-z][a-z0-9+.-]*$/i.test(source.scheme)) return;
	const file = path.join(bundle, "Contents", "Info.plist");
	const info = JSON.parse(
		execFileSync("/usr/bin/plutil", ["-convert", "json", "-o", "-", file], {
			encoding: "utf8",
		}),
	);
	const types: { CFBundleURLSchemes?: string[] }[] = Array.isArray(info.CFBundleURLTypes)
		? info.CFBundleURLTypes
		: [];
	if (types.some((type) => type.CFBundleURLSchemes?.includes(source.scheme))) return;
	info.CFBundleURLTypes = [
		...types,
		{
			CFBundleURLName: source.id,
			CFBundleTypeRole: "Viewer",
			CFBundleURLSchemes: [source.scheme],
		},
	];
	execFileSync("/usr/bin/plutil", ["-convert", "xml1", "-o", file, "-"], {
		input: JSON.stringify(info),
	});
}

export function packageMacApp(executable: string, desktop: string, source: DesktopFiles): string {
	const directory = path.join(desktop, "package");
	fs.mkdirSync(directory, { recursive: true });
	const stage = fs.mkdtempSync(path.join(directory, ".stage-"));
	const name = `${source.id}.app`;
	const bundle = path.join(stage, name);
	const destination = path.join(directory, name);
	const backup = path.join(stage, "previous.app");
	let keepBackup = false;
	try {
		execFileSync("/usr/bin/ditto", [path.resolve(executable, "../../.."), bundle]);
		copyApp(path.join(bundle, "Contents", "Resources", "app"), source);
		registerScheme(bundle, source);
		signMacRuntime(bundle, true);
		if (fs.existsSync(destination)) fs.renameSync(destination, backup);
		try {
			fs.renameSync(bundle, destination);
		} catch (error) {
			if (fs.existsSync(backup)) {
				keepBackup = true;
				fs.renameSync(backup, destination);
				keepBackup = false;
			}
			throw error;
		}
		return destination;
	} finally {
		if (!keepBackup) fs.rmSync(stage, { force: true, recursive: true });
	}
}
