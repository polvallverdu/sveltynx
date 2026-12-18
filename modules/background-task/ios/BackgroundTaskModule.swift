import BackgroundTasks
import Sveltynx
import UIKit

private let identifier = "dev.sveltynx.backgroundtask.processing"
private let taskType = "backgroundTask"
private let expired = Notification.Name("SveltynxBackgroundTasksExpired")

final class BackgroundTaskModule: NativeModule {
	private var observer: NSObjectProtocol?

	override func define() {
		asyncFunction("status") { _ in
			// The user can turn background work off for the app, or for all of them in Low Power Mode.
			await MainActor.run { UIApplication.shared.backgroundRefreshStatus == .available ? 2 : 1 }
		}
		asyncFunction("register") { args in
			let (name, options) = (try args.string(0), try args.options(1).plain)
			Tasks.register(name, type: taskType, options: options)
			await MainActor.run { BackgroundWork.schedule() }
			return nil
		}
		asyncFunction("trigger") { _ in
			await BackgroundWork.runAll()
			return true
		}
	}

	override func onObserve(_ event: String, observed: Bool) {
		guard event == "expired" else { return }
		if observed {
			observer = NotificationCenter.default.addObserver(forName: expired, object: nil, queue: .main) { [weak self] _ in
				self?.emit("expired")
			}
		} else if let observer {
			NotificationCenter.default.removeObserver(observer)
		}
	}

	override func onDestroy() {
		if let observer { NotificationCenter.default.removeObserver(observer) }
	}

	/// iOS wants to know who runs the work before the app has finished launching.
	override class func onLaunch() { BackgroundWork.launch() }
}

/// One `BGProcessingTask` for all tasks, as often as the one with the shortest interval asks. iOS
/// chooses when, mostly at night while the phone charges.
@MainActor enum BackgroundWork: TaskConsumer {
	static func launch() {
		Tasks.consumers[taskType] = BackgroundWork.self
		BGTaskScheduler.shared.register(forTaskWithIdentifier: identifier, using: nil) { work in
			Task { @MainActor in handle(work) }
		}
		schedule()
	}

	static func stop(_ task: RegisteredTask) { schedule() }

	static func schedule() {
		let tasks = Tasks.of(type: taskType)
		guard !tasks.isEmpty else {
			BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: identifier)
			return
		}
		let minutes = tasks.map { ($0.options["minimumInterval"] as? Double) ?? 12 * 60 }.min() ?? 12 * 60
		let request = BGProcessingTaskRequest(identifier: identifier)
		request.requiresNetworkConnectivity = true
		request.earliestBeginDate = Date(timeIntervalSinceNow: max(minutes, 15) * 60)
		do {
			try BGTaskScheduler.shared.submit(request)
		} catch {
			// The Simulator has no scheduler. `e -l objc -- (void)[[BGTaskScheduler sharedScheduler]
			// _simulateLaunchForTaskWithIdentifier:@"dev.sveltynx.backgroundtask.processing"]` runs it.
			NSLog("[sveltynx] Background tasks could not be scheduled: %@", error.localizedDescription)
		}
	}

	private static func handle(_ work: BGTask) {
		let running = Task { @MainActor in
			let failed = await runAll()
			schedule()
			work.setTaskCompleted(success: !failed)
		}
		work.expirationHandler = {
			NotificationCenter.default.post(name: expired, object: nil)
			running.cancel()
			Task { @MainActor in schedule() }
		}
	}

	/// Runs each task, one after the other. Whether one failed.
	@discardableResult static func runAll() async -> Bool {
		var failed = false
		for task in Tasks.of(type: taskType) {
			if Task.isCancelled { break }
			let result = await Tasks.run(task.name, data: nil, timeout: 9 * 60)
			if let error = result.error { NSLog("[sveltynx] The background task %@ failed: %@", task.name, error) }
			failed = failed || result.error != nil || (result.value as? NSNumber)?.intValue == 2
		}
		return failed
	}
}
