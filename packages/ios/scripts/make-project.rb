#!/usr/bin/env ruby
# Writes the Xcode project that a new app starts with: ios/App.xcodeproj.
#
#   ruby make-project.rb <the app's ios folder>
#
# It needs the `xcodeproj` gem, which CocoaPods brings. Run it only to change the project itself.
# The result is checked in, in packages/create/template/ios and in examples/gallery/ios, and the
# folders must stay the same.
#
# The project takes what "sveltynx ios" writes into ../.sveltynx/ios: the Info.plist, the build
# settings of sveltynx.config.js, the icon and colors, and the library, as a link to
# packages/ios. The phone's bundle is ../.sveltynx/bundle.
require "fileutils"
require "xcodeproj"

folder = File.expand_path(ARGV.fetch(0) { abort "Usage: make-project.rb <the app's ios folder>" })
generated = "../.sveltynx/ios"
FileUtils.mkdir_p(File.join(folder, "App"))
File.write(File.join(folder, "App/App.swift"), <<~SWIFT)
  import Sveltynx
  import UIKit

  // Everything the app does is in the Sveltynx package. Add what only this app needs here.
  @main
  final class App: SveltynxAppDelegate {}
SWIFT

path = File.join(folder, "App.xcodeproj")
FileUtils.rm_rf(path)
project = Xcodeproj::Project.new(path, false, 56)
project.root_object.attributes["LastUpgradeCheck"] = "1600"
project.root_object.attributes["LastSwiftUpdateCheck"] = "1600"

target = project.new_target(:application, "App", :ios, "15.0")
target.product_reference.name = "App.app"

# Files. The ones next to the project are the app's own. The rest "sveltynx ios" writes.
group = project.main_group.new_group("App", "App")
target.add_file_references([group.new_file("App.swift")])
built = project.main_group.new_group("sveltynx", nil, "SOURCE_ROOT")
assets = built.new_reference("#{generated}/Assets.xcassets")
assets.last_known_file_type = "folder.assetcatalog"
bundle = built.new_reference("../.sveltynx/bundle")
bundle.last_known_file_type = "folder"
bundle.name = "bundle"
settings_file = built.new_reference("#{generated}/app.xcconfig")
settings_file.last_known_file_type = "text.xcconfig"
plist = built.new_reference("#{generated}/Info.plist")
plist.last_known_file_type = "text.plist.xml"
entitlements = built.new_reference("#{generated}/App.entitlements")
entitlements.last_known_file_type = "text.plist.entitlements"
target.resources_build_phase.add_file_reference(assets)
target.resources_build_phase.add_file_reference(bundle)
privacy = built.new_reference("#{generated}/PrivacyInfo.xcprivacy")
privacy.last_known_file_type = "text.xml"
target.resources_build_phase.add_file_reference(privacy)

# The library: packages/ios, through a link that "sveltynx ios" makes.
package = project.new(Xcodeproj::Project::Object::XCLocalSwiftPackageReference)
package.relative_path = "#{generated}/package"
project.root_object.package_references << package
product = project.new(Xcodeproj::Project::Object::XCSwiftPackageProductDependency)
product.product_name = "Sveltynx"
target.package_product_dependencies << product
linked = project.new(Xcodeproj::Project::Object::PBXBuildFile)
linked.product_ref = product
target.frameworks_build_phase.files << linked

common = {
  "IPHONEOS_DEPLOYMENT_TARGET" => "15.0",
  "SWIFT_VERSION" => "5.0",
  "TARGETED_DEVICE_FAMILY" => "1,2",
  "PRODUCT_NAME" => "App",
  "ASSETCATALOG_COMPILER_APPICON_NAME" => "AppIcon",
  "INFOPLIST_FILE" => "#{generated}/Info.plist",
  # Keys of the Info.plist that are not in the file, such as INFOPLIST_KEY_NSCameraUsageDescription,
  # are added to it.
  "GENERATE_INFOPLIST_FILE" => "YES",
  "CODE_SIGN_ENTITLEMENTS" => "#{generated}/App.entitlements",
  "CODE_SIGN_STYLE" => "Automatic",
  "ENABLE_USER_SCRIPT_SANDBOXING" => "NO",
  # Lynx registers its elements and services when it loads, which needs the whole of its libraries.
  "OTHER_LDFLAGS" => ["$(inherited)", "-ObjC"],
  "LD_RUNPATH_SEARCH_PATHS" => ["$(inherited)", "@executable_path/Frameworks"],
  "CLANG_ENABLE_MODULES" => "YES",
  "SWIFT_EMIT_LOC_STRINGS" => "NO",
}
project.build_configurations.each do |configuration|
  configuration.build_settings.merge!(common)
  configuration.base_configuration_reference = settings_file
end
target.build_configurations.each do |configuration|
  configuration.build_settings.merge!(common)
  # The bundle's name, which iOS says before a sign-in, comes from the product's. The rest stays App.
  configuration.build_settings.merge!(
    "EXECUTABLE_NAME" => "App",
    "PRODUCT_MODULE_NAME" => "App",
    "PRODUCT_NAME" => "$(SVELTYNX_APP_NAME)",
    "WRAPPER_NAME" => "App.app",
  )
  configuration.base_configuration_reference = settings_file
end
target.build_configurations.find { |c| c.name == "Debug" }.build_settings.merge!(
  "INFOPLIST_FILE" => "#{generated}/Info.Debug.plist",
  "SWIFT_ACTIVE_COMPILATION_CONDITIONS" => "DEBUG",
  "SWIFT_OPTIMIZATION_LEVEL" => "-Onone",
  "ONLY_ACTIVE_ARCH" => "YES",
  "DEBUG_INFORMATION_FORMAT" => "dwarf",
)
target.build_configurations.find { |c| c.name == "Release" }.build_settings.merge!(
  "SWIFT_COMPILATION_MODE" => "wholemodule",
  "DEBUG_INFORMATION_FORMAT" => "dwarf-with-dsym",
  "VALIDATE_PRODUCT" => "YES",
)

project.predictabilize_uuids
project.save

scheme = Xcodeproj::XCScheme.new
scheme.add_build_target(target)
scheme.set_launch_target(target)
scheme.launch_action.build_configuration = "Debug"
scheme.archive_action.build_configuration = "Release"
scheme.save_as(path, "App", true)

File.write(File.join(folder, "gitignore"), <<~IGNORE)
  xcuserdata
  *.xcuserstate
  **/xcshareddata/swiftpm
  DerivedData
  build
IGNORE
