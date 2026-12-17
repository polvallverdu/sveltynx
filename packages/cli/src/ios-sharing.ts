import fs from "node:fs";
import path from "node:path";
import type { IosSharingConfig, ResolvedConfig } from "./config.js";
import { shareController } from "./ios-sharing-controller.js";

const keys = {
	supportsText: "NSExtensionActivationSupportsText",
	supportsWebUrlWithMaxCount: "NSExtensionActivationSupportsWebURLWithMaxCount",
	supportsImageWithMaxCount: "NSExtensionActivationSupportsImageWithMaxCount",
	supportsMovieWithMaxCount: "NSExtensionActivationSupportsMovieWithMaxCount",
	supportsFileWithMaxCount: "NSExtensionActivationSupportsFileWithMaxCount",
	supportsWebPageWithMaxCount: "NSExtensionActivationSupportsWebPageWithMaxCount",
	supportsAttachmentsWithMaxCount: "NSExtensionActivationSupportsAttachmentsWithMaxCount",
} as const;

const id = (number: number) =>
	`5E17A9E200000000000000${number.toString(16).toUpperCase().padStart(2, "0")}`;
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

const add = (entry: string) => `\n\t\t\t\t${entry}, /* Sveltynx share extension */`;

function projectWithExtension(project: string, options: Required<IosSharingConfig>): string {
	const rootId = /rootObject = ([A-F\d]{24,32})/.exec(project)?.[1];
	const app =
		/([A-F\d]{24,32}) \/\* App \*\/ = \{\s+isa = PBXNativeTarget;([\s\S]*?)\n\t\t\};/.exec(project);
	const products = /(productRefGroup = )([A-F\d]{24,32})/.exec(project)?.[2];
	if (!rootId || !app?.[1] || !products)
		throw new Error("Could not locate the App target for sharing.ios");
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
			CODE_SIGN_ENTITLEMENTS = "../.sveltynx/ios/share/Share.entitlements";
			CODE_SIGN_STYLE = Automatic;
			CURRENT_PROJECT_VERSION = "$(inherited)";
			GENERATE_INFOPLIST_FILE = NO;
			INFOPLIST_FILE = "../.sveltynx/ios/share/Info.plist";
			PRODUCT_BUNDLE_IDENTIFIER = ${JSON.stringify(options.extensionBundleIdentifier)};
			PRODUCT_NAME = SveltynxShare;
			SDKROOT = iphoneos;
			SUPPORTED_PLATFORMS = "iphoneos iphonesimulator";
			SKIP_INSTALL = YES;
			SWIFT_VERSION = 5.0;
			TARGETED_DEVICE_FAMILY = "1,2";
		}; name = ${name}; };`;
	return base.replace(
		/\n\t\};\n\trootObject/,
		`
/* Begin Sveltynx generated share extension */
		${product} = {isa = PBXFileReference; explicitFileType = "wrapper.app-extension"; path = SveltynxShare.appex; sourceTree = BUILT_PRODUCTS_DIR; };
		${source} = {isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = "../.sveltynx/ios/share/ShareViewController.swift"; sourceTree = SOURCE_ROOT; };
		${build} = {isa = PBXBuildFile; fileRef = ${source}; };
		${embedded} = {isa = PBXBuildFile; fileRef = ${product}; settings = {ATTRIBUTES = (RemoveHeadersOnCopy, ); }; };
		${sources} = {isa = PBXSourcesBuildPhase; buildActionMask = 2147483647; files = (${build}, ); runOnlyForDeploymentPostprocessing = 0; };
		${embed} = {isa = PBXCopyFilesBuildPhase; buildActionMask = 2147483647; dstPath = ""; dstSubfolderSpec = 13; files = (${embedded}, ); name = "Embed Share Extension"; runOnlyForDeploymentPostprocessing = 0; };
		${proxy} = {isa = PBXContainerItemProxy; containerPortal = ${rootId}; proxyType = 1; remoteGlobalIDString = ${target}; remoteInfo = SveltynxShare; };
		${dependency} = {isa = PBXTargetDependency; target = ${target}; targetProxy = ${proxy}; };
		${target} = {isa = PBXNativeTarget; buildConfigurationList = ${configurations}; buildPhases = (${sources}, ); buildRules = (); dependencies = (); name = SveltynxShare; productName = SveltynxShare; productReference = ${product}; productType = "com.apple.product-type.app-extension"; };
		${debug} = ${settings("Debug")}
		${release} = ${settings("Release")}
		${configurations} = {isa = XCConfigurationList; buildConfigurations = (${debug}, ${release}, ); defaultConfigurationIsVisible = 0; defaultConfigurationName = Release; };
/* End Sveltynx generated share extension */
	};
	rootObject`,
	);
}

/** Remove the generated share target before updating or comparing the app project. */
export function withoutIosShareExtension(project: string): string {
	return project
		.replace(
			/\n\/\* Begin Sveltynx generated share extension \*\/[\s\S]*?\/\* End Sveltynx generated share extension \*\//g,
			"",
		)
		.replace(/\n[^\n]*\/\* Sveltynx share extension \*\//g, "");
}

export function syncIosSharing(
	root: string,
	config: ResolvedConfig,
	write: (file: string, content: string) => void,
	plist: (value: Record<string, unknown>) => string,
): void {
	const options = config.sharing.ios;
	const projectFile = path.join(root, "ios", "App.xcodeproj", "project.pbxproj");
	if (!fs.existsSync(projectFile)) {
		if (options) throw new Error("sharing.ios requires ios/App.xcodeproj");
		return;
	}
	const before = fs.readFileSync(projectFile, "utf8");
	const original = withoutIosShareExtension(before);
	const after = options ? projectWithExtension(original, options) : original;
	if (options) {
		const { activationRule, appGroupId } = options;
		const rule =
			typeof activationRule === "string"
				? activationRule
				: Object.fromEntries(
						Object.entries(keys)
							.map(([key, plistKey]) => [plistKey, activationRule[key as keyof typeof keys]])
							.filter(([, value]) => value),
					);
		write(
			"share/Info.plist",
			plist({
				CFBundleDisplayName: config.name,
				CFBundleExecutable: "$(EXECUTABLE_NAME)",
				CFBundleIdentifier: "$(PRODUCT_BUNDLE_IDENTIFIER)",
				CFBundleName: "$(PRODUCT_NAME)",
				CFBundlePackageType: "XPC!",
				CFBundleShortVersionString: config.version,
				CFBundleVersion: String(config.build),
				SveltynxShareAppGroup: appGroupId,
				SveltynxShareAppScheme: config.scheme,
				NSExtension: {
					NSExtensionPointIdentifier: "com.apple.share-services",
					NSExtensionPrincipalClass: "$(PRODUCT_MODULE_NAME).ShareViewController",
					NSExtensionAttributes: { NSExtensionActivationRule: rule },
				},
			}),
		);
		write(
			"share/Share.entitlements",
			plist({ "com.apple.security.application-groups": [appGroupId] }),
		);
		write("share/ShareViewController.swift", shareController);
	} else {
		fs.rmSync(path.join(root, ".sveltynx", "ios", "share"), { recursive: true, force: true });
	}
	if (before !== after) fs.writeFileSync(projectFile, after);
}
