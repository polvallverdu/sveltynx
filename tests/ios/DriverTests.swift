import XCTest

/// Drives `examples/notes`. The tests share one app and one guest, and run in the order of their names.
final class DriverTests: XCTestCase {
	let id = ProcessInfo.processInfo.environment["SVELTYNX_APP"] ?? "dev.sveltynx.notes"
	/// Where the screenshots go. `run.sh` sets it.
	let shots = ProcessInfo.processInfo.environment["SVELTYNX_SHOTS"] ?? NSTemporaryDirectory() + "sveltynx-shots"
	let guest = "Try it without an account"
	var app: XCUIApplication { XCUIApplication(bundleIdentifier: id) }

	override func setUp() { continueAfterFailure = false }

	func shot(_ name: String) {
		let picture = app.screenshot()
		let kept = XCTAttachment(screenshot: picture)
		kept.name = name
		kept.lifetime = .keepAlways
		add(kept)
		try? FileManager.default.createDirectory(atPath: shots, withIntermediateDirectories: true)
		try? picture.pngRepresentation.write(to: URL(fileURLWithPath: "\(shots)/\(name).png"))
	}
	/// Waits for an element, and says what was on the screen if it does not come.
	@discardableResult
	func must(_ element: XCUIElement, _ what: String, _ seconds: Double = 10) -> XCUIElement {
		if !element.waitForExistence(timeout: seconds) {
			print("MISSING \(what)\n" + app.debugDescription)
			shot("missing-" + what.replacingOccurrences(of: " ", with: "-"))
			XCTFail("missing \(what)")
		}
		return element
	}
	func button(_ name: String) -> XCUIElement { app.buttons[name].firstMatch }
	/// A note in the list, which is read as one thing: its time, title, text and labels.
	func note(_ words: String) -> XCUIElement {
		app.links.matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch
	}
	func line(_ number: Int) -> XCUIElement { app.textViews["Line \(number) of the checklist"] }
	/// Without its capitals, which the phone's keyboard chooses.
	func text(_ field: XCUIElement) -> String? { (field.value as? String)?.lowercased() }
	/// Types on the phone's keyboard, so the words go where the cursor is. `typeText` does not see the
	/// focus of a `textarea`.
	func type(_ words: String) {
		must(app.keyboards.firstMatch, "the keyboard")
		for letter in words {
			if letter == "\n" {
				must(app.keyboards.buttons["Return"], "the return key").tap()
				continue
			}
			let small = app.keys[String(letter)]
			(small.exists ? small : must(app.keys[letter.uppercased()], "the key \(letter)")).tap()
		}
	}
	func openNote() {
		must(note("Shopping"), "the note in the list", 20).tap()
		must(line(2), "the second line")
	}

	/// Leaves the guest of an earlier run, and comes in as a new one.
	func test1_guest() {
		app.launch()
		if button("Settings").waitForExistence(timeout: 8) { signOut() }
		must(button(guest), "the button for guests", 20)
		shot("1-welcome")
		button(guest).tap()
		must(note("A good place to start"), "the first notes", 20)
		shot("1-list")
	}

	/// The title has the cursor. Enter makes the next line, which gets it, and leaves nothing in the one before.
	func test2_note() {
		app.launch()
		must(button("New note"), "the button for a note", 20).tap()
		let title = must(app.textViews["Title"], "the title")
		type("shopping")
		XCTAssertEqual(text(title), "shopping")
		button("To do").tap()
		must(line(1), "the first line")
		sleep(1)
		type("milk\n")
		must(line(2), "the second line")
		sleep(1)
		type("bread")
		XCTAssertEqual(text(line(1)), "milk")
		XCTAssertEqual(text(line(2)), "bread")
		XCTAssertLessThan(line(1).frame.height, 60, "the first line is as high as two")
		app.switches.firstMatch.tap()
		shot("2-note")
		button("Notes").tap()
		must(note("1 of 2 done"), "the ticked line in the list")
	}

	func test3_search() {
		app.launch()
		let field = must(app.textFields["Search everything"], "the search", 20)
		field.tap()
		field.typeText("brea")
		XCTAssertTrue(note("Night train").waitForNonExistence(timeout: 10), "the search shows a note without the word")
		must(note("Shopping"), "the note in what was found")
		shot("3-search")
		button("Clear").tap()
		must(note("Night train"), "the whole list")
	}

	/// The app starts again with the same guest and the same note.
	func test4_restart() {
		app.launch()
		openNote()
		app.terminate()
		app.launch()
		openNote()
		XCTAssertEqual(text(line(2)), "bread")
		shot("4-restart")
	}

	/// Deletes the guest with its notes, so that nothing stays on the server.
	func test5_signOut() {
		app.launch()
		must(button("Settings"), "the settings", 20)
		signOut()
		must(button(guest), "the button for guests", 20)
	}

	private func signOut() {
		button("Settings").tap()
		must(button("Sign out"), "the button to sign out").tap()
		must(app.alerts.buttons["Delete them"], "the question").tap()
	}
}
