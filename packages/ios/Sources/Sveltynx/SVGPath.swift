import CoreGraphics
import Foundation

/// The `d` of an SVG `<path>`, as a `CGPath`. Icon sets such as Lucide are written in it.
public enum SVGPath {
	public static func parse(_ data: String) -> CGPath? {
		var scanner = Scanner(data)
		let path = CGMutablePath()
		var current = CGPoint.zero
		var start = CGPoint.zero
		var lastControl: CGPoint?
		var lastCommand: Character = " "
		var command: Character = " "

		while true {
			scanner.skipSeparators()
			if scanner.isAtEnd { break }
			if let next = scanner.command() { command = next } else if command == " " { return nil }
			let relative = command.isLowercase
			let origin = relative ? current : .zero
			switch Character(command.uppercased()) {
			case "M":
				guard let x = scanner.number(), let y = scanner.number() else { return nil }
				current = CGPoint(x: origin.x + x, y: origin.y + y)
				start = current
				path.move(to: current)
				// More pairs after a move are lines.
				command = relative ? "l" : "L"
				lastControl = nil
			case "L":
				guard let x = scanner.number(), let y = scanner.number() else { return nil }
				current = CGPoint(x: origin.x + x, y: origin.y + y)
				path.addLine(to: current)
				lastControl = nil
			case "H":
				guard let x = scanner.number() else { return nil }
				current = CGPoint(x: origin.x + x, y: current.y)
				path.addLine(to: current)
				lastControl = nil
			case "V":
				guard let y = scanner.number() else { return nil }
				current = CGPoint(x: current.x, y: origin.y + y)
				path.addLine(to: current)
				lastControl = nil
			case "C":
				guard let a = scanner.number(), let b = scanner.number(), let c = scanner.number(),
					let d = scanner.number(), let e = scanner.number(), let f = scanner.number()
				else { return nil }
				let one = CGPoint(x: origin.x + a, y: origin.y + b)
				let two = CGPoint(x: origin.x + c, y: origin.y + d)
				current = CGPoint(x: origin.x + e, y: origin.y + f)
				path.addCurve(to: current, control1: one, control2: two)
				lastControl = two
			case "S":
				guard let c = scanner.number(), let d = scanner.number(), let e = scanner.number(), let f = scanner.number()
				else { return nil }
				let one = reflect(lastControl, around: current, if: "CS", lastCommand)
				let two = CGPoint(x: origin.x + c, y: origin.y + d)
				current = CGPoint(x: origin.x + e, y: origin.y + f)
				path.addCurve(to: current, control1: one, control2: two)
				lastControl = two
			case "Q":
				guard let a = scanner.number(), let b = scanner.number(), let c = scanner.number(), let d = scanner.number()
				else { return nil }
				let control = CGPoint(x: origin.x + a, y: origin.y + b)
				current = CGPoint(x: origin.x + c, y: origin.y + d)
				path.addQuadCurve(to: current, control: control)
				lastControl = control
			case "T":
				guard let c = scanner.number(), let d = scanner.number() else { return nil }
				let control = reflect(lastControl, around: current, if: "QT", lastCommand)
				current = CGPoint(x: origin.x + c, y: origin.y + d)
				path.addQuadCurve(to: current, control: control)
				lastControl = control
			case "A":
				guard let rx = scanner.number(), let ry = scanner.number(), let rotation = scanner.number(),
					let large = scanner.flag(), let sweep = scanner.flag(), let x = scanner.number(), let y = scanner.number()
				else { return nil }
				let end = CGPoint(x: origin.x + x, y: origin.y + y)
				addArc(to: path, from: current, to: end, rx: rx, ry: ry, rotation: rotation, large: large, sweep: sweep)
				current = end
				lastControl = nil
			case "Z":
				path.closeSubpath()
				current = start
				lastControl = nil
			default:
				return nil
			}
			lastCommand = command
		}
		return path
	}

	/// The control point that a smooth curve takes from the one before, if that was a curve of its kind.
	private static func reflect(_ control: CGPoint?, around point: CGPoint, if kinds: String, _ last: Character) -> CGPoint {
		guard let control, kinds.contains(Character(last.uppercased())) else { return point }
		return CGPoint(x: 2 * point.x - control.x, y: 2 * point.y - control.y)
	}

	/// An elliptical arc, as the Bézier curves that draw it. The steps are in the SVG specification,
	/// "Elliptical arc implementation notes".
	private static func addArc(
		to path: CGMutablePath, from p0: CGPoint, to p1: CGPoint, rx rawRx: CGFloat, ry rawRy: CGFloat,
		rotation: CGFloat, large: Bool, sweep: Bool
	) {
		if p0 == p1 { return }
		var rx = abs(rawRx)
		var ry = abs(rawRy)
		if rx == 0 || ry == 0 { return path.addLine(to: p1) }
		let phi = rotation * .pi / 180
		let cosPhi = cos(phi)
		let sinPhi = sin(phi)
		let dx = (p0.x - p1.x) / 2
		let dy = (p0.y - p1.y) / 2
		let x1 = cosPhi * dx + sinPhi * dy
		let y1 = -sinPhi * dx + cosPhi * dy
		let lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry)
		if lambda > 1 {
			rx *= lambda.squareRoot()
			ry *= lambda.squareRoot()
		}
		let numerator = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1
		let denominator = rx * rx * y1 * y1 + ry * ry * x1 * x1
		var factor = denominator == 0 ? 0 : (max(0, numerator / denominator)).squareRoot()
		if large == sweep { factor = -factor }
		let cxp = factor * rx * y1 / ry
		let cyp = -factor * ry * x1 / rx
		let cx = cosPhi * cxp - sinPhi * cyp + (p0.x + p1.x) / 2
		let cy = sinPhi * cxp + cosPhi * cyp + (p0.y + p1.y) / 2
		let start = atan2((y1 - cyp) / ry, (x1 - cxp) / rx)
		var delta = atan2((-y1 - cyp) / ry, (-x1 - cxp) / rx) - start
		if sweep, delta < 0 { delta += 2 * .pi }
		if !sweep, delta > 0 { delta -= 2 * .pi }
		let segments = Int((abs(delta) / (.pi / 2)).rounded(.up))
		let step = delta / CGFloat(max(segments, 1))
		let alpha = 4 / 3 * tan(step / 4)
		var angle = start
		for _ in 0..<max(segments, 1) {
			let next = angle + step
			let c1 = CGPoint(x: cos(angle) - alpha * sin(angle), y: sin(angle) + alpha * cos(angle))
			let c2 = CGPoint(x: cos(next) + alpha * sin(next), y: sin(next) - alpha * cos(next))
			let end = CGPoint(x: cos(next), y: sin(next))
			func place(_ point: CGPoint) -> CGPoint {
				CGPoint(
					x: cosPhi * rx * point.x - sinPhi * ry * point.y + cx,
					y: sinPhi * rx * point.x + cosPhi * ry * point.y + cy)
			}
			path.addCurve(to: place(end), control1: place(c1), control2: place(c2))
			angle = next
		}
	}

	/// Reads the numbers and letters of a path.
	private struct Scanner {
		private let characters: [Character]
		private var index = 0

		init(_ text: String) { characters = Array(text) }

		var isAtEnd: Bool { index >= characters.count }

		mutating func skipSeparators() {
			while index < characters.count, characters[index].isWhitespace || characters[index] == "," { index += 1 }
		}

		mutating func command() -> Character? {
			guard index < characters.count, characters[index].isLetter, characters[index] != "e", characters[index] != "E" else {
				return nil
			}
			defer { index += 1 }
			return characters[index]
		}

		/// `1`, `-.5`, `3e-2`. Numbers may run together, as in `1.5.5` and `1-2`.
		mutating func number() -> CGFloat? {
			skipSeparators()
			let begin = index
			if index < characters.count, characters[index] == "-" || characters[index] == "+" { index += 1 }
			var digits = false
			while index < characters.count, characters[index].isNumber { index += 1; digits = true }
			if index < characters.count, characters[index] == "." {
				index += 1
				while index < characters.count, characters[index].isNumber { index += 1; digits = true }
			}
			guard digits else {
				index = begin
				return nil
			}
			if index < characters.count, characters[index] == "e" || characters[index] == "E" {
				let mark = index
				index += 1
				if index < characters.count, characters[index] == "-" || characters[index] == "+" { index += 1 }
				if index < characters.count, characters[index].isNumber {
					while index < characters.count, characters[index].isNumber { index += 1 }
				} else {
					index = mark
				}
			}
			return Double(String(characters[begin..<index])).map { CGFloat($0) }
		}

		/// The flags of an arc are one digit each, and may have nothing between them.
		mutating func flag() -> Bool? {
			skipSeparators()
			guard index < characters.count, characters[index] == "0" || characters[index] == "1" else { return nil }
			defer { index += 1 }
			return characters[index] == "1"
		}
	}
}
