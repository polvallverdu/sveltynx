import fs from "node:fs";
import path from "node:path";
import type { ResolvedConfig } from "./config.js";
import type { NativePackage } from "./modules.js";

/** The package whose apps get the extension. */
export const WIDGETS_PACKAGE = "@sveltynx/widgets";

const id = (number: number) =>
	`5E17A9E300000000000000${number.toString(16).toUpperCase().padStart(2, "0")}`;
const target = id(1);
const product = id(2);
const source = id(3);
const build = id(4);
const sources = id(5);
const embed = id(6);
const embedded = id(7);
const dependency = id(8);
const configurations = id(9);
const debug = id(10);
const release = id(11);
const proxy = id(12);

const NAME = "SveltynxWidgets";
const add = (entry: string) => `\n\t\t\t\t${entry}, /* Sveltynx widget extension */`;
const quote = (text: string) => JSON.stringify(text);

/** The App target of the project gets the extension, which it builds first and embeds. */
function projectWithExtension(project: string, bundleIdentifier: string): string {
	const rootId = /rootObject = ([A-F\d]{24,32})/.exec(project)?.[1];
	const app =
		/([A-F\d]{24,32}) \/\* App \*\/ = \{\s+isa = PBXNativeTarget;([\s\S]*?)\n\t\t\};/.exec(project);
	const products = /(productRefGroup = )([A-F\d]{24,32})/.exec(project)?.[2];
	if (!rootId || !app?.[1] || !products)
		throw new Error("Could not find the App target in ios/App.xcodeproj for the widget extension");
	const appTarget = app[0]
		.replace(/(buildPhases = \()/, `$1${add(embed)}`)
		.replace(/(dependencies = \()/, `$1${add(dependency)}`);
	const base = project
		.replace(app[0], appTarget)
		.replace(/(\btargets = \()/, `$1${add(target)}`)
		.replace(
			new RegExp(`(${products}[^\\n]* = \\{\\s+isa = PBXGroup;\\s+children = \\()`),
			`$1${add(product)}`,
		);
	const settings = (name: string) =>
		`{isa = XCBuildConfiguration; buildSettings = {
			CODE_SIGN_ENTITLEMENTS = "../.sveltynx/ios/widgets/Widgets.entitlements";
			CODE_SIGN_STYLE = Automatic;
			GENERATE_INFOPLIST_FILE = NO;
			INFOPLIST_FILE = "../.sveltynx/ios/widgets/Info.plist";
			IPHONEOS_DEPLOYMENT_TARGET = 16.1;
			LD_RUNPATH_SEARCH_PATHS = "$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks";
			PRODUCT_BUNDLE_IDENTIFIER = ${quote(bundleIdentifier)};
			PRODUCT_NAME = ${NAME};
			SDKROOT = iphoneos;
			SKIP_INSTALL = YES;
			SUPPORTED_PLATFORMS = "iphoneos iphonesimulator";
			SWIFT_VERSION = 5.0;
			TARGETED_DEVICE_FAMILY = "1,2";
		}; name = ${name}; };`;
	return base.replace(
		/\n\t\};\n\trootObject/,
		`
/* Begin Sveltynx generated widget extension */
		${product} = {isa = PBXFileReference; explicitFileType = "wrapper.app-extension"; path = ${NAME}.appex; sourceTree = BUILT_PRODUCTS_DIR; };
		${source} = {isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = "../.sveltynx/ios/widgets/Widgets.swift"; sourceTree = SOURCE_ROOT; };
		${build} = {isa = PBXBuildFile; fileRef = ${source}; };
		${embedded} = {isa = PBXBuildFile; fileRef = ${product}; settings = {ATTRIBUTES = (RemoveHeadersOnCopy, ); }; };
		${sources} = {isa = PBXSourcesBuildPhase; buildActionMask = 2147483647; files = (${build}, ); runOnlyForDeploymentPostprocessing = 0; };
		${embed} = {isa = PBXCopyFilesBuildPhase; buildActionMask = 2147483647; dstPath = ""; dstSubfolderSpec = 13; files = (${embedded}, ); name = "Embed Widget Extension"; runOnlyForDeploymentPostprocessing = 0; };
		${proxy} = {isa = PBXContainerItemProxy; containerPortal = ${rootId}; proxyType = 1; remoteGlobalIDString = ${target}; remoteInfo = ${NAME}; };
		${dependency} = {isa = PBXTargetDependency; target = ${target}; targetProxy = ${proxy}; };
		${target} = {isa = PBXNativeTarget; buildConfigurationList = ${configurations}; buildPhases = (${sources}, ); buildRules = (); dependencies = (); name = ${NAME}; productName = ${NAME}; productReference = ${product}; productType = "com.apple.product-type.app-extension"; };
		${debug} = ${settings("Debug")}
		${release} = ${settings("Release")}
		${configurations} = {isa = XCConfigurationList; buildConfigurations = (${debug}, ${release}, ); defaultConfigurationIsVisible = 0; defaultConfigurationName = Release; };
/* End Sveltynx generated widget extension */
	};
	rootObject`,
	);
}

/** Removes the generated widget target, before updating or comparing the app's project. */
export function withoutIosWidgetExtension(project: string): string {
	return project
		.replace(
			/\n\/\* Begin Sveltynx generated widget extension \*\/[\s\S]*?\/\* End Sveltynx generated widget extension \*\//g,
			"",
		)
		.replace(/\n[^\n]*\/\* Sveltynx widget extension \*\//g, "");
}

/** The `WidgetBundle`: Swift wants a type of its own for each widget, as `Widget` is made with `init()`. */
export function widgetBundle(config: ResolvedConfig): string {
	const { widgets } = config.widgets;
	const types = widgets.map(({ name }) => `SveltynxWidget_${name}`);
	const structs = widgets.map(
		(widget, index) => `
struct ${types[index]}: Widget {
	var body: some WidgetConfiguration {
		StaticConfiguration(kind: ${quote(widget.name)}, provider: SveltynxProvider(name: ${quote(widget.name)})) { entry in
			SveltynxWidgetView(name: ${quote(widget.name)}, entry: entry)
		}
		.configurationDisplayName(${quote(widget.displayName)})
		.description(${quote(widget.description)})
		.supportedFamilies([${widget.supportedFamilies.map((family) => `.${family}`).join(", ")}])${
			widget.contentMarginsDisabled ? "\n\t\t.contentMarginsDisabled()" : ""
		}
	}
}
`,
	);
	return `// "sveltynx ios" writes it from the widgets of sveltynx.config.js.
@main
struct SveltynxWidgetBundle: WidgetBundle {
	var body: some Widget {
${[...types.map((type) => `${type}()`), "SveltynxLiveActivity()"].map((line) => `\t\t${line}\n`).join("")}	}
}
${structs.join("")}`;
}

/** The extension's Swift: the package's shared files and its extension's, and the bundle, in one file. */
export function extensionSource(folder: string, config: ResolvedConfig): string {
	const files = ["ios/Shared", "extension"].flatMap((part) => {
		const dir = path.join(folder, part);
		return fs.existsSync(dir)
			? fs
					.readdirSync(dir)
					.filter((file) => file.endsWith(".swift"))
					.sort()
					.map((file) => path.join(dir, file))
			: [];
	});
	const parts = files.map(
		(file) => `// ${path.relative(folder, file)}\n${fs.readFileSync(file, "utf8")}`,
	);
	return [
		`// Made by "sveltynx ios" from ${WIDGETS_PACKAGE}. Changes here are lost.\n`,
		...parts,
		widgetBundle(config),
	].join("\n");
}

/**
 * Adds a widget extension to the Xcode project of an app that uses `@sveltynx/widgets`, and removes
 * it from one that does not. It holds the app's widgets and its Live Activities.
 */
export function syncIosWidgets(
	root: string,
	config: ResolvedConfig,
	modules: NativePackage[],
	write: (file: string, content: string) => void,
	plist: (value: Record<string, unknown>) => string,
): boolean {
	const used = modules.find(({ name }) => name === WIDGETS_PACKAGE);
	const projectFile = path.join(root, "ios", "App.xcodeproj", "project.pbxproj");
	if (!fs.existsSync(projectFile)) return false;
	const before = fs.readFileSync(projectFile, "utf8");
	const original = withoutIosWidgetExtension(before);
	const { widgets, groupIdentifier, bundleIdentifier } = config.widgets;
	if (used && widgets.length > 9) {
		throw new Error("iOS takes at most 9 widgets in widgets.widgets, with the Live Activities");
	}
	const after = used ? projectWithExtension(original, bundleIdentifier) : original;
	if (used) {
		write(
			"widgets/Info.plist",
			plist({
				CFBundleDisplayName: config.name,
				CFBundleExecutable: "$(EXECUTABLE_NAME)",
				CFBundleIdentifier: "$(PRODUCT_BUNDLE_IDENTIFIER)",
				CFBundleName: "$(PRODUCT_NAME)",
				CFBundlePackageType: "XPC!",
				CFBundleShortVersionString: config.version,
				CFBundleVersion: String(config.build),
				SveltynxWidgetsAppGroup: groupIdentifier,
				NSExtension: { NSExtensionPointIdentifier: "com.apple.widgetkit-extension" },
			}),
		);
		write(
			"widgets/Widgets.entitlements",
			plist({ "com.apple.security.application-groups": [groupIdentifier] }),
		);
		write("widgets/Widgets.swift", extensionSource(used.folder, config));
	} else {
		fs.rmSync(path.join(root, ".sveltynx", "ios", "widgets"), { recursive: true, force: true });
	}
	if (before !== after) fs.writeFileSync(projectFile, after);
	return Boolean(used);
}
