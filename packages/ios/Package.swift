// swift-tools-version: 5.9
import PackageDescription

// The same Lynx as packages/android. Lynx publishes its iOS frameworks through this Swift package.
let lynx = "4.3.0"

let package = Package(
	name: "Sveltynx",
	platforms: [.iOS(.v15)],
	products: [.library(name: "Sveltynx", targets: ["Sveltynx"])],
	dependencies: [
		.package(url: "https://github.com/lynx-family/lynx-spm.git", exact: Version(stringLiteral: lynx))
	],
	targets: [
		.target(
			name: "Sveltynx",
			dependencies: [
				.product(name: "Lynx", package: "lynx-spm"),
				.product(name: "XElement", package: "lynx-spm"),
			],
			// AnimaX in XElement still links kUTTypePNG from MobileCoreServices.
			linkerSettings: [.linkedFramework("MobileCoreServices")]
		)
	]
)
