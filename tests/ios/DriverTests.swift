import XCTest

final class DriverTests: XCTestCase {
	let id = ProcessInfo.processInfo.environment["SVELTYNX_APP"] ?? "dev.sveltynx.notes"
	/// Where the screenshots go. `run.sh` sets it.
	let shots = ProcessInfo.processInfo.environment["SVELTYNX_SHOTS"] ?? NSTemporaryDirectory() + "sveltynx-shots"
	var app: XCUIApplication { XCUIApplication(bundleIdentifier: id) }

	func shot(_ name: String) {
		let a = XCTAttachment(screenshot: app.screenshot()); a.name = name; a.lifetime = .keepAlways; add(a)
		let path = "\(shots)/\(name).png"
		try? FileManager.default.createDirectory(atPath: (path as NSString).deletingLastPathComponent, withIntermediateDirectories: true)
		try? app.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: path))
	}
	func text(_ s: String) -> XCUIElement { app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", s)).firstMatch }
	func has(_ s: String, _ t: Double = 8) -> Bool { text(s).waitForExistence(timeout: t) }
	func must(_ s: String, _ t: Double = 8) {
		if !has(s, t) { print("MISSING \(s)\n" + app.debugDescription); shot("missing-" + s.replacingOccurrences(of: " ", with: "_")) }
		XCTAssertTrue(text(s).exists, "missing \(s)")
	}
	func tap(_ s: String) { must(s); text(s).tap() }
	func swipeBack() {
		let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.0, dy: 0.5)).withOffset(CGVector(dx: 2, dy: 0))
		let to = app.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.5))
		from.press(forDuration: 0.05, thenDragTo: to)
	}

	/// The app comes back on the screen it left, so go to the list.
	func launchToList() {
		app.launch(); must("Notes", 15); sleep(2)
		if text("Delete").exists { swipeBack(); sleep(1) }
		tap("Notes")
	}

	// The tests share one app and one server, and run in this order: online, then the rest.
	// Phase 1: sign in, tabs, long list, forms, swipe back, rotation.
	func test1_online() {
		let user = "ios\(Int(Date().timeIntervalSince1970))"
		app.launch()
		if has("Settings", 15) { print("COOKIE SESSION SURVIVED RELAUNCH"); tap("Settings"); tap("Sign out") }
		must("Continue", 20)
		shot("01-login")
		text("Continue").tap()
		must("Write your name")
		shot("02-login-errors")
		let name = app.textFields.firstMatch
		name.tap(); name.typeText(user)
		let pass = app.secureTextFields.firstMatch
		pass.tap(); pass.typeText("password1")
		shot("03-keyboard")
		tap("Continue")
		must("You have no notes yet", 15)
		sleep(2); shot("04-signed-in")
		// iOS 26 only: the first touch after signing in does nothing, so spend it here. The cause is not
		// known (see tests/ios/README.md).
		app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3)).tap(); sleep(1)
		// Tabs
		tap("Settings"); must("Appearance"); shot("05-settings")
		tap("Add them"); must("Added 1000 notes", 15); shot("06-added")
		tap("Search"); must("Find a note"); shot("07-search")
		tap("Notes")
		// Long list
		sleep(2); shot("08-list")
		for _ in 0..<8 { app.swipeUp(velocity: .fast) }
		sleep(2); shot("09-list-scrolled")
		for _ in 0..<8 { app.swipeUp(velocity: .fast) }
		sleep(2); shot("09b-list-scrolled-more")
		for _ in 0..<20 { app.swipeDown(velocity: .fast) }
		// Swipe back
		let rows = app.descendants(matching: .any).matching(NSPredicate(format: "label MATCHES %@", "^[A-Za-z ]+ [0-9]+$")).allElementsBoundByIndex.filter { $0.isHittable && $0.frame.height > 50 }
		print("ROWS \(rows.map { $0.label })")
		rows[1].tap()
		must("Delete", 8)
		shot("10-detail")
		swipeBack(); sleep(1)
		shot("11-after-swipe-back")
		XCTAssertFalse(text("Delete").exists, "still on detail after swipe back")
		// Forms: new note
		tap("New note"); must("Title"); shot("12-new")
		let title = app.textFields.firstMatch
		title.tap(); title.typeText("From iOS")
		app.swipeUp()
		tap("Save"); must("Saved", 8); shot("14-saved")
		// Rotation
		XCUIDevice.shared.orientation = .landscapeLeft; sleep(2); shot("15-landscape")
		let w = app.windows.firstMatch.frame
		print("LANDSCAPE window \(w)")
		XCTAssertGreaterThan(w.width, w.height)
		tap("Settings"); sleep(1); shot("16-landscape-settings")
		XCUIDevice.shared.orientation = .portrait; sleep(2); shot("17-portrait")
		// Dark mode
		// The three choices have no accessible label, so they are tapped where they are.
		app.coordinate(withNormalizedOffset: CGVector(dx: 0.78, dy: 0.2325)).tap(); sleep(1); shot("18-dark")
		app.coordinate(withNormalizedOffset: CGVector(dx: 0.22, dy: 0.2325)).tap(); sleep(1)
		tap("Notes")
	}

	func test2a_visit() {
		app.launch(); must("From iOS", 15); tap("From iOS"); must("Delete", 8); sleep(1)
		swipeBack(); must("Groceries 1")
	}
	func test2b_offline() {
		app.launch()
		if !has("From iOS", 15) { shot("off-missing-list"); print("OFFLINE\n" + app.debugDescription) }
		XCTAssertTrue(text("From iOS").exists, "seen list not shown offline")
		shot("off-1-list")
		tap("From iOS"); sleep(2); shot("off-2-seen-detail")
		XCTAssertTrue(has("Delete", 4), "seen detail not shown offline")
		swipeBack(); sleep(1)
		tap("Groceries 1"); sleep(3); shot("off-3-unseen-detail")
		XCTAssertTrue(has("It did not work", 6) || has("Try again", 2), "unseen page should show error")
		swipeBack(); sleep(1)
		XCTAssertTrue(has("Groceries 1", 4), "app stays after error")
		tap("Settings"); sleep(1); shot("off-4-settings")
	}

	func test3_dark() {
		app.launch(); must("Settings", 15); tap("Settings"); must("Appearance")
		let dark = app.coordinate(withNormalizedOffset: CGVector(dx: 0.78, dy: 0.2325))
		let system = app.coordinate(withNormalizedOffset: CGVector(dx: 0.22, dy: 0.2325))
		dark.tap(); sleep(2); shot("dark-1")
		tap("Notes"); sleep(2); shot("dark-2")
		tap("Settings"); sleep(1); system.tap(); sleep(1); shot("dark-3-system")
	}

	func test4_link() {
		let sb = XCUIApplication(bundleIdentifier: "com.apple.springboard")
		let open = sb.buttons["Open"]
		XCTAssertTrue(open.waitForExistence(timeout: 90), "no open prompt")
		open.tap()
		XCTAssertTrue(app.wait(for: .runningForeground, timeout: 20))
		print("LINK search=\(has("Find a note", 15)) settings=\(text("Appearance").exists)")
		shot("link-opened")
	}

	func test5_backArrow() {
		launchToList(); must("Groceries 1", 15)
		tap("Groceries 1"); must("Delete", 8); sleep(1)
		print("BACKARROW-NOW")
		app.coordinate(withNormalizedOffset: CGVector(dx: 0.059, dy: 0.103)).tap()
		sleep(3)
		must("Groceries 1")
	}

	func test6_backArrowDark() {
		app.launch(); must("Settings", 15); tap("Settings"); must("Appearance")
		app.coordinate(withNormalizedOffset: CGVector(dx: 0.78, dy: 0.2325)).tap(); sleep(1)
		tap("Notes"); must("Groceries 1", 8)
		tap("Groceries 1"); must("Delete", 8); sleep(1)
		app.coordinate(withNormalizedOffset: CGVector(dx: 0.059, dy: 0.103)).tap()
		sleep(3)
		must("Groceries 1")
		tap("Settings"); sleep(1)
		app.coordinate(withNormalizedOffset: CGVector(dx: 0.22, dy: 0.2325)).tap(); sleep(1)
	}

	func test8_backHandler() {
		app.launch(); must("Search", 15)
		// The note that test1_online saved sorts far down the list, so search finds it.
		tap("Search"); must("Find a note")
		let field = app.textFields.firstMatch; field.tap(); field.typeText("From iOS\n")
		must("From iOS", 10); tap("From iOS"); must("Delete", 8); sleep(1)
		tap("Delete"); must("Delete this note?"); shot("bh-1-dialog")
		// The edge swipe closes the dialog and leaves the screen where it is.
		swipeBack(); sleep(1); shot("bh-2-after-edge")
		XCTAssertFalse(text("Delete this note?").exists, "edge swipe did not close the dialog")
		XCTAssertTrue(has("Delete", 3), "edge swipe left the detail screen")
		// A swipe from the middle must not pop the screen while the dialog is open.
		tap("Delete"); must("Delete this note?")
		let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.5))
		let to = app.coordinate(withNormalizedOffset: CGVector(dx: 0.95, dy: 0.5))
		from.press(forDuration: 0.05, thenDragTo: to); sleep(1); shot("bh-3-after-middle")
		XCTAssertTrue(text("Delete this note?").exists, "middle swipe closed or popped it")
		app.coordinate(withNormalizedOffset: CGVector(dx: 0.582, dy: 0.542)).tap(); sleep(1)
		XCTAssertTrue(has("Delete", 3), "still on the detail screen after Keep it")
		// Without a dialog the same swipe from the middle may pop the screen (iOS 26); log what happens.
		from.press(forDuration: 0.05, thenDragTo: to); sleep(1); shot("bh-4-middle-no-dialog")
		print("MIDDLE SWIPE WITHOUT DIALOG popped=\(!text("Delete").exists)")
	}

	// State restoration, in two steps. `run.sh restore` ends the app's process between them.
	func test9a_openThenHome() {
		launchToList(); must("Groceries 1", 15); tap("Groceries 1"); must("Delete", 8); sleep(2)
		XCUIDevice.shared.press(.home); sleep(3)
	}
	func test9b_afterRestart() {
		app.activate(); sleep(4); shot("restore")
		XCTAssertTrue(text("Delete").exists, "the note was not restored")
	}
}
