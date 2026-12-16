#!/usr/bin/env ruby
# Writes the Xcode project that holds the tests: <folder>/Driver.xcodeproj.
#
#   ruby make.rb <folder>
#
# It needs the `xcodeproj` gem, which CocoaPods brings. `run.sh` calls it.
require "xcodeproj"

folder = File.expand_path(ARGV[0] || ".")
project = Xcodeproj::Project.new(File.join(folder, "Driver.xcodeproj"))
target = project.new_target(:ui_test_bundle, "Driver", :ios, "17.0")
group = project.main_group.new_group("Driver", File.expand_path("..", __FILE__))
target.add_file_references([group.new_file("DriverTests.swift")])
target.build_configurations.each do |config|
  config.build_settings["PRODUCT_BUNDLE_IDENTIFIER"] = "dev.sveltynx.driver"
  config.build_settings["GENERATE_INFOPLIST_FILE"] = "YES"
  config.build_settings["SWIFT_VERSION"] = "5.0"
  config.build_settings["TEST_TARGET_NAME"] = ""
end
project.save
Xcodeproj::XCScheme.new.tap do |scheme|
  scheme.add_test_target(target)
  scheme.save_as(File.join(folder, "Driver.xcodeproj"), "Driver", true)
end
