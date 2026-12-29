import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

/** What a package with native code says about it, under `sveltynx` in its package.json. */
export interface NativeManifest {
	/** The folder with the Gradle project of an Android library. */
	android?: string;
	macos?: {
		/** The folder with Swift sources compiled into a desktop camera processor library. */
		path?: string;
		/** CameraView processor names and their Objective-C classes. */
		frameProcessors?: Record<string, string>;
		/** Goes into the macOS app's Info.plist, including permission messages. */
		infoPlist?: Record<string, unknown>;
	};
	ios?: {
		/** The folder with the Swift files. */
		path: string;
		/** A folder with C files, and the header in `include` that Swift gets by importing `<id>_c`. */
		c?: string;
		/** What compiling the C files defines. With `when`, only if the app's config says so. */
		cDefines?: { define: string; when?: string }[];
		/** The module names that JavaScript uses, and the Swift class of each. */
		modules?: Record<string, string>;
		/** The tags of its own elements, and the Swift class of each. */
		elements?: Record<string, string>;
		/** Built frameworks it ships, such as `ios/Engine.xcframework`: each is a target of its own name. */
		xcframeworks?: string[];
		/** Apple's frameworks and libraries it links, such as `AVFoundation` or `sqlite3`. */
		frameworks?: string[];
		libraries?: string[];
		/**
		 * Swift packages it uses. With `when`, such as `"maps.ios=maplibre"`, only if the app's config
		 * says so. `define` enables a Swift compilation condition in the target using the package.
		 */
		packages?: {
			url: string;
			version: string;
			products: string[];
			when?: string;
			define?: string;
		}[];
		/** Goes into the app's Info.plist, such as the reason it asks for the camera. */
		infoPlist?: Record<string, unknown>;
		entitlements?: Record<string, unknown>;
		/** Goes into Apple's privacy manifest: the reason for each call that Apple wants one for. */
		privacyInfo?: Record<string, unknown>;
	};
}

export interface NativePackage {
	name: string;
	/** Its name in Gradle and Swift: `@sveltynx/secure-store` is `sveltynx_secure_store`. */
	id: string;
	folder: string;
	manifest: NativeManifest;
	/** The packages it depends on, whose Swift it can import. */
	uses: string[];
}

interface PackageJson {
	name?: string;
	dependencies?: Record<string, string>;
	devDependencies?: Record<string, string>;
	peerDependencies?: Record<string, string>;
	sveltynx?: NativeManifest;
}

const read = (file: string) => JSON.parse(fs.readFileSync(file, "utf8")) as PackageJson;

/** Its folder is looked for by hand, as `exports` may hide the package.json. */
export function findPackageManifest(from: NodeJS.Require, name: string): string | undefined {
	for (const folder of from.resolve.paths(name) ?? []) {
		const manifest = path.join(folder, name, "package.json");
		if (fs.existsSync(manifest)) return fs.realpathSync(manifest);
	}
	return undefined;
}

/**
 * The packages with native code that the app uses, directly or through another package, and those
 * in its own `modules` folder.
 */
export function findModules(root: string): NativePackage[] {
	const found = new Map<string, NativePackage>();
	const seen = new Set<string>();
	const visit = (file: string, isApp: boolean) => {
		if (seen.has(file)) return;
		seen.add(file);
		const { name, dependencies, devDependencies, peerDependencies, sveltynx } = read(file);
		if (name && sveltynx && !isApp) {
			const id = name.replace(/^@/, "").replace(/\W+/g, "_");
			const other = found.get(id);
			const folder = path.dirname(file);
			if (other && other.folder !== folder) {
				throw new Error(
					`The app has two copies of ${name}: ${other.folder} and ${folder}. A phone can hold one`,
				);
			}
			const uses = Object.keys({ ...dependencies, ...peerDependencies });
			found.set(id, { name, id, folder, manifest: sveltynx, uses });
		}
		const from = createRequire(file);
		for (const other of Object.keys({ ...dependencies, ...(isApp && devDependencies) })) {
			const next = findPackageManifest(from, other);
			if (next) visit(next, false);
		}
	};
	const app = path.join(root, "package.json");
	if (fs.existsSync(app)) visit(app, true);
	const own = path.join(root, "modules");
	if (fs.existsSync(own)) {
		for (const folder of fs.readdirSync(own)) {
			const manifest = path.join(own, folder, "package.json");
			if (fs.existsSync(manifest)) visit(fs.realpathSync(manifest), false);
		}
	}
	return [...found.values()].sort((a, b) => a.id.localeCompare(b.id));
}

const quote = (text: string) => JSON.stringify(text);

/** An element extends one of Lynx's classes. The package of `@sveltynx/ios` says which 4 it is. */
const LYNX = {
	url: "https://github.com/lynx-family/lynx-spm.git",
	version: "4.0.0",
	products: ["Lynx"],
};

/** The target of a built framework: its file's name, as `Engine` for `ios/Engine.xcframework`. */
export const binaryName = (file: string) => path.posix.basename(file, ".xcframework");

/** The Swift package that holds every module's files, in a target of its own for each. */
export function swiftPackage(
	modules: NativePackage[],
	chosen: (when: string) => boolean = () => false,
): string {
	const lines = (items: string[], indent: string) =>
		items.map((item) => `${indent}${item},\n`).join("");
	const wanted = (one: { when?: string }) => !one.when || chosen(one.when);
	const used = modules.flatMap(({ manifest }) => [
		...(manifest.ios?.packages ?? []).filter(wanted),
		...(manifest.ios?.elements ? [LYNX] : []),
	]);
	const packages = new Map(used.map((one) => [one.url, one]));
	// Swift names a package after the end of its address.
	const packageName = (url: string) => path.posix.basename(url).replace(/\.git$/, "");
	const targets = modules.flatMap(({ id, manifest, uses }) => {
		const { frameworks = [], libraries = [], elements } = manifest.ios ?? {};
		const packages = (manifest.ios?.packages ?? []).filter(wanted);
		const dependencies = [
			`.product(name: "Sveltynx", package: "package")`,
			...modules.filter(({ name }) => uses.includes(name)).map((other) => quote(other.id)),
			...(manifest.ios?.c ? [quote(`${id}_c`)] : []),
			...(manifest.ios?.xcframeworks ?? []).map((file) => quote(binaryName(file))),
			...(elements ? [...packages, LYNX] : packages).flatMap(({ url, products }) =>
				products.map(
					(product) => `.product(name: ${quote(product)}, package: ${quote(packageName(url))})`,
				),
			),
		];
		const defines = packages.flatMap(({ define }) => (define ? [`.define(${quote(define)})`] : []));
		const settings = [
			...frameworks.map((name) => `.linkedFramework(${quote(name)})`),
			...libraries.map((name) => `.linkedLibrary(${quote(name)})`),
		];
		const swift = `.target(
			name: ${quote(id)},
			dependencies: [
${lines(dependencies, "\t\t\t\t")}			],
			path: ${quote(`Sources/${id}`)}${
				defines.length
					? `,
			swiftSettings: [
${lines(defines, "\t\t\t\t")}			]`
					: ""
			}${
				settings.length
					? `,
			linkerSettings: [
${lines(settings, "\t\t\t\t")}			]`
					: ""
			}
		)`;
		const cDefines = (manifest.ios?.cDefines ?? [])
			.filter(wanted)
			.map(({ define }) => `.define(${quote(define)})`);
		const c = `.target(name: ${quote(`${id}_c`)}, path: ${quote(`Sources/${id}_c`)}${
			cDefines.length ? `, cSettings: [${cDefines.join(", ")}]` : ""
		})`;
		const binaries = (manifest.ios?.xcframeworks ?? []).map(
			(file) =>
				`.binaryTarget(name: ${quote(binaryName(file))}, path: ${quote(`Binaries/${path.posix.basename(file)}`)})`,
		);
		return [...binaries, ...(manifest.ios?.c ? [c] : []), swift];
	});
	return `// swift-tools-version: 5.9
// "sveltynx ios" writes this file from the packages the app uses.
import PackageDescription

let package = Package(
	name: "modules",
	platforms: [.iOS(.v15)],
	products: [.library(name: "SveltynxModules", targets: ["SveltynxModules"])],
	dependencies: [
		.package(path: "../package"),
${lines(
	[...packages.values()].map(
		({ url, version }) => `.package(url: ${quote(url)}, from: ${quote(version)})`,
	),
	"\t\t",
)}	],
	targets: [
		.target(name: "SveltynxModules", dependencies: [${modules.map(({ id }) => quote(id)).join(", ")}]),
${lines(targets, "\t\t")}	]
)
`;
}
