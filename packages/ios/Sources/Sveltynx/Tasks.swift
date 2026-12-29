import Foundation
import Lynx
import UIKit

/// A task that a module registered: what runs it, and how. `options` are those of JavaScript.
public struct RegisteredTask {
	public let name: String
	public let type: String
	public let options: [String: Any]

	func describe() -> [String: Any] { ["taskName": name, "taskType": type, "options": options] }
}

/// What a module does when its task is unregistered, such as stopping location updates. The module
/// adds it in `onLaunch`: `Tasks.consumers["location"] = LocationTasks.self`.
public protocol TaskConsumer {
	@MainActor static func stop(_ task: RegisteredTask)
}

/// What a task gave back. `error` is set if it threw, or if the app does not define it.
public struct TaskResult {
	public let value: Any?
	public let error: String?
}

/// The registered tasks, which outlive the app, and the way to run one. A module registers a task
/// when JavaScript asks it to, and runs it when iOS tells it: `await Tasks.run(name, data)`.
public enum Tasks {
	@MainActor public static var consumers: [String: TaskConsumer.Type] = [:]
	private static let saved = UserDefaults(suiteName: "sveltynx-tasks") ?? .standard

	public static func register(_ name: String, type: String, options: [String: Any]) {
		let json = try? JSONSerialization.data(withJSONObject: ["type": type, "options": options])
		saved.set(json, forKey: name)
	}

	public static func find(_ name: String) -> RegisteredTask? {
		guard let data = saved.data(forKey: name) else { return nil }
		return read(name, data)
	}

	public static var all: [RegisteredTask] {
		saved.dictionaryRepresentation().compactMap { name, value in (value as? Data).flatMap { read(name, $0) } }
	}

	public static func of(type: String) -> [RegisteredTask] { all.filter { $0.type == type } }

	/// Forgets the task, and tells its module to stop what runs it.
	@MainActor public static func unregister(_ name: String) {
		guard let task = find(name) else { return }
		saved.removeObject(forKey: name)
		consumers[task.type]?.stop(task)
	}

	private static func read(_ name: String, _ data: Data) -> RegisteredTask? {
		guard let value = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
			let type = value["type"] as? String
		else { return nil }
		return RegisteredTask(name: name, type: type, options: value["options"] as? [String: Any] ?? [:])
	}

	/// Runs the task in the app's JavaScript, which starts without a page if it has to, and gives what
	/// the task returned. A task that the app no longer defines is unregistered.
	@MainActor public static func run(
		_ name: String, data: Any?, error: [String: Any]? = nil, timeout: TimeInterval = 60
	) async -> TaskResult {
		await TaskRuntime.current().run(name, data: data, error: error, timeout: timeout)
	}

	/// The plain value of what JavaScript gave, to keep.
	public static func plain(_ value: Any?) -> Any? {
		switch value {
		case let options as Options: return options.plain
		case let args as Args: return args.plain
		default: return value
		}
	}
}

/// Lynx's engine without a page, running the background half of the app's own bundle. That loads the
/// app's `src/tasks.ts`, says which tasks it defined, and runs them one by one when asked. It stops a
/// while after the last one. One per process, on the main thread.
@MainActor final class TaskRuntime: NSObject, LynxBackgroundRuntimeLifecycle {
	private static var shared: TaskRuntime?
	private let host = ModuleHost(controller: nil)
	private var engine: LynxBackgroundRuntime?
	private var names: Set<String>?
	private var failure: String?
	private var waitingForNames: [CheckedContinuation<Void, Never>] = []
	private var running: [Int: CheckedContinuation<TaskResult, Never>] = [:]
	private var lastId = 0
	private var stopTimer: Timer?
	private let started = Date()

	/// For how long the engine waits for another task, as location updates come in bursts.
	private static let idle: TimeInterval = 30
	private static let loadTimeout: TimeInterval = 20

	static func current() -> TaskRuntime {
		if let shared { return shared }
		let fresh = TaskRuntime()
		shared = fresh
		fresh.start()
		return fresh
	}

	private func start() {
		host.tasks = self
		let options = LynxBackgroundRuntimeOptions()
		options.register(SveltynxModule.self, param: NSNull())
		options.register(LynxModules.self, param: host)
		options.presetData = LynxTemplateData(dictionary: ["sveltynxTasks": true])
		options.globalProps = LynxTemplateData(dictionary: [
			"platform": "ios",
			"isActive": false,
			"locale": Locale.preferredLanguages.first ?? "en",
			"storage": Storage.all,
			"server": Settings.taskServer,
		])
		Runtime.start()
		let fresh = LynxBackgroundRuntime(options: options)
		fresh.addLifecycleClient(self)
		engine = fresh
		Task.detached(priority: .userInitiated) {
			let loaded = Result { try Self.bundle() }
			await MainActor.run {
				guard self.engine === fresh else { return }
				switch loaded {
				case .success(let data):
					// It draws nothing, and Lynx crashes on a style sheet with "@media" here (lynx#11443).
					let option = LynxTemplateBundleOption()
					option.skipCSS = true
					guard let bundle = LynxTemplateBundle(template: data, option: option) else {
						self.ready(failure: "The bundle could not be decoded")
						return
					}
					if let error = bundle.errorMsg() {
						self.ready(failure: error)
						return
					}
					fresh.evaluateTemplateBundle(
						"/app-service.js", widthBundle: bundle, withJSFile: "/app-service.js")
				case .failure(let error):
					self.ready(failure: "The bundle did not load: \(error.localizedDescription)")
				}
			}
		}
	}

	/// In development the computer's, if it answers. Else the update the app runs, or its own.
	nonisolated private static func bundle() throws -> Data {
		#if DEBUG
		if let address = URL(string: "\(Settings.devBundle)/main.lynx.bundle"),
			let data = try? Data(contentsOf: address)
		{
			return data
		}
		#endif
		let file = Updates.shared?.fileForTasks("main.lynx.bundle") ?? Assets.folder.appendingPathComponent("main.lynx.bundle")
		return try Data(contentsOf: file)
	}

	nonisolated func runtime(_ runtime: LynxBackgroundRuntime, didReceiveError error: Error) {
		NSLog("[sveltynx] A background task's JavaScript failed: %@", (error as? LynxError)?.summaryMessage ?? error.localizedDescription)
	}

	/// JavaScript loaded the app's tasks.
	func ready(_ defined: [String]) {
		NSLog("[sveltynx] Background tasks ready in %.0f ms: %@", Date().timeIntervalSince(started) * 1000, defined.joined(separator: ", "))
		names = Set(defined)
		for waiting in waitingForNames { waiting.resume() }
		waitingForNames = []
	}

	private func ready(failure: String) {
		self.failure = failure
		for waiting in waitingForNames { waiting.resume() }
		waitingForNames = []
	}

	func finish(_ id: Int, _ value: Any?, _ error: String?) {
		running.removeValue(forKey: id)?.resume(returning: TaskResult(value: value, error: error))
	}

	func run(_ name: String, data: Any?, error: [String: Any]?, timeout: TimeInterval) async -> TaskResult {
		stopTimer?.invalidate()
		defer {
			if running.isEmpty {
				stopTimer = Timer.scheduledTimer(withTimeInterval: Self.idle, repeats: false) { _ in
					Task { @MainActor in self.destroy() }
				}
			}
		}
		if names == nil, failure == nil {
			let timer = Timer.scheduledTimer(withTimeInterval: Self.loadTimeout, repeats: false) { _ in
				Task { @MainActor in if self.names == nil { self.ready(failure: "it did not load in time") } }
			}
			await withCheckedContinuation { waitingForNames.append($0) }
			timer.invalidate()
		}
		guard let names else {
			let reason = failure ?? ""
			destroy()
			return TaskResult(value: nil, error: "The app's tasks did not start: \(reason)")
		}
		guard names.contains(name) else {
			NSLog("[sveltynx] The task %@ ran, and the app does not define it in src/tasks.ts. It is unregistered.", name)
			Tasks.unregister(name)
			return TaskResult(value: nil, error: "ERR_TASK_NOT_DEFINED")
		}
		lastId += 1
		let id = lastId
		let state: String =
			switch UIApplication.shared.applicationState {
			case .active: "active"
			case .inactive: "inactive"
			default: "background"
			}
		let run: [String: Any?] = [
			"id": id, "data": data, "error": error,
			"executionInfo": ["eventId": UUID().uuidString, "taskName": name, "appState": state],
		]
		let limit = Timer.scheduledTimer(withTimeInterval: timeout, repeats: false) { _ in
			Task { @MainActor in self.finish(id, nil, "The task \(name) took longer than \(Int(timeout)) s") }
		}
		defer { limit.invalidate() }
		return await withCheckedContinuation { waiting in
			running[id] = waiting
			do {
				try host.find("TaskManager").emit("run", run)
			} catch {
				finish(id, nil, error.localizedDescription)
			}
		}
	}

	private func destroy() {
		if Self.shared === self { Self.shared = nil }
		stopTimer?.invalidate()
		engine = nil
		host.destroy()
		for waiting in running.values { waiting.resume(returning: TaskResult(value: nil, error: "The task's engine stopped")) }
		running = [:]
	}
}

/// `TaskManager` of JavaScript: the registered tasks, and the engine's half of running them.
final class TaskManagerModule: NativeModule {
	override func define() {
		function("isAvailable") { _ in true }
		asyncFunction("isRegistered") { args in Tasks.find(try args.string(0)) != nil }
		asyncFunction("options") { args in Tasks.find(try args.string(0))?.options }
		asyncFunction("registered") { _ in Tasks.all.map { $0.describe() } }
		asyncFunction("unregister") { args in
			let name = try args.string(0)
			await MainActor.run { Tasks.unregister(name) }
			return nil
		}
		asyncFunction("unregisterAll") { _ in
			await MainActor.run { for task in Tasks.all { Tasks.unregister(task.name) } }
			return nil
		}
		function("ready") { [weak self] args in
			let names = try args.list(0)
			let defined = try (0..<names.count).map { try names.string($0) }
			try MainActor.assumeIsolated { try self?.runtime().ready(defined) }
			return nil
		}
		function("finish") { [weak self] args in
			let (id, value, error) = (try args.int(0), Tasks.plain(args[1]), try args.stringOrNil(2))
			try MainActor.assumeIsolated { try self?.runtime().finish(id, value, error) }
			return nil
		}
	}

	@MainActor private func runtime() throws -> TaskRuntime {
		guard let tasks = host?.tasks else {
			throw ModuleError("ERR_NOT_TASK_RUNTIME", "Only the engine of background tasks runs them")
		}
		return tasks
	}
}
