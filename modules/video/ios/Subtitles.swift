import Foundation
import Sveltynx

/// A file of subtitles that is not in the film. AVPlayer cannot add one to a film, so its lines are
/// read here and drawn over the picture.
final class OutsideSubtitles {
	struct Cue {
		let start: Double
		let end: Double
		let text: String
	}

	let uri: String
	let language: String
	let label: String?
	private(set) var cues: [Cue] = []

	init(uri: String, language: String, label: String?) {
		self.uri = uri
		self.language = language
		self.label = label
	}

	func load(headers: [String: String]) async {
		guard let url = URL(string: currentAddress(uri)) else { return }
		var request = URLRequest(url: url)
		for (name, value) in headers { request.setValue(value, forHTTPHeaderField: name) }
		guard let (data, _) = try? await URLSession.shared.data(for: request),
			let text = String(data: data, encoding: .utf8)
		else { return }
		let parsed = Self.parse(text)
		await MainActor.run { cues = parsed }
	}

	/// The line at this time, if any.
	func text(at time: Double) -> String? {
		cues.first { $0.start <= time && time < $0.end }?.text
	}

	/// WebVTT, and SubRip, which differs only in its commas and numbers.
	static func parse(_ text: String) -> [Cue] {
		let blocks = text.replacingOccurrences(of: "\r\n", with: "\n").components(separatedBy: "\n\n")
		return blocks.compactMap { block in
			let lines = block.split(separator: "\n", omittingEmptySubsequences: false).map(String.init)
			guard let at = lines.firstIndex(where: { $0.contains("-->") }) else { return nil }
			let times = lines[at].components(separatedBy: "-->")
			guard times.count == 2, let start = seconds(times[0]), let end = seconds(times[1]) else { return nil }
			let body = lines[(at + 1)...].joined(separator: "\n")
				.replacingOccurrences(of: "<[^>]+>", with: "", options: .regularExpression)
				.trimmingCharacters(in: .whitespacesAndNewlines)
			return body.isEmpty ? nil : Cue(start: start, end: end, text: body)
		}
	}

	/// "01:02:03.456", "02:03.456" or SubRip's "01:02:03,456", and what follows it.
	private static func seconds(_ text: String) -> Double? {
		let time = text.trimmingCharacters(in: .whitespaces).split(separator: " ").first.map(String.init) ?? ""
		let parts = time.replacingOccurrences(of: ",", with: ".").split(separator: ":").compactMap { Double($0) }
		guard (2...3).contains(parts.count) else { return nil }
		return parts.reduce(0) { $0 * 60 + $1 }
	}
}
