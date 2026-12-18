import Foundation
import Sveltynx

/// What tasks leave for the page's checks to find, in a file that both see.
final class ProbeModule: NativeModule {
	private static let notes = UserDefaults(suiteName: "probe")!

	override func define() {
		function("set") { args in
			Self.notes.set(try args.string(1), forKey: try args.string(0))
			return nil
		}
		function("get") { args in Self.notes.string(forKey: try args.string(0)) }
		function("clear") { _ in
			for key in Self.notes.dictionaryRepresentation().keys { Self.notes.removeObject(forKey: key) }
			return nil
		}
		function("log") { args in
			NSLog("sveltynx-probe %@", try args.string(0))
			return nil
		}
		/// Milliseconds since iOS started the app's process.
		function("sinceStart") { _ in ProcessInfo.processInfo.systemUptime * 1000 - Self.started }
		function("hasPage") { [weak self] _ in !(self?.isInBackgroundTask ?? true) }
	}

	private static let started: Double = {
		var info = kinfo_proc()
		var size = MemoryLayout<kinfo_proc>.size
		var name = [CTL_KERN, KERN_PROC, KERN_PROC_PID, getpid()]
		sysctl(&name, 4, &info, &size, nil, 0)
		let start = info.kp_proc.p_un.__p_starttime
		let since = Date().timeIntervalSince1970 - (Double(start.tv_sec) + Double(start.tv_usec) / 1_000_000)
		return ProcessInfo.processInfo.systemUptime * 1000 - since * 1000
	}()
}
