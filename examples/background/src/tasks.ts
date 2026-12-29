// The phone runs this file, without a page, when it wakes the app for a task.
import { BackgroundTaskResult } from "@sveltynx/background-task";
import type { LocationObject, LocationRegion } from "@sveltynx/location";
import * as Notifications from "@sveltynx/notifications";
import * as TaskManager from "@sveltynx/task-manager";
import { nativeModule } from "sveltynx/module";

const probe = nativeModule("Probe");

/** What a task leaves for the page's checks, and for the log. */
function note(key: string, value: Record<string, unknown>) {
	const runs = Number(JSON.parse(probe.call<string | null>("get", key) ?? '{"runs":0}').runs) + 1;
	const text = JSON.stringify({
		...value,
		runs,
		at: Date.now(),
		sinceStart: probe.call<number>("sinceStart"),
		hasPage: probe.call<boolean>("hasPage"),
	});
	probe.call("set", key, text);
	probe.call("log", `TASK ${key} ${text}`);
}

TaskManager.defineTask("periodic", async () => {
	// The network works without a page too.
	let status = 0;
	try {
		status = (await fetch("https://example.com/", { method: "HEAD" })).status;
	} catch {
		status = -1;
	}
	note("periodic", { status });
	return BackgroundTaskResult.Success;
});

TaskManager.defineTask<{ locations: LocationObject[] }>("places", ({ data, error }) => {
	const locations = data?.locations ?? [];
	const last = locations[locations.length - 1]?.coords;
	note("places", { count: locations.length, last: last && [last.latitude, last.longitude], error });
});

TaskManager.defineTask<{ eventType: number; region: LocationRegion }>("fences", ({ data }) => {
	note(`fence-${data.region.identifier}`, { eventType: data.eventType, state: data.region.state });
});

TaskManager.defineTask("push", ({ data }) => {
	note("push", { data: data as Record<string, unknown> });
});

/** Shows a notification now, and one 5 s later, while the engine still waits for another task. */
TaskManager.defineTask("notify", async () => {
	const show = (title: string, trigger: Notifications.NotificationTriggerInput) =>
		Notifications.scheduleNotificationAsync({
			identifier: title,
			content: { title },
			trigger,
		}).then(() => "ok", String);
	note("notify", {
		now: await show("from a task", null),
		later: await show("later, from a task", {
			type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
			seconds: 5,
		}),
	});
});

/** Holds the engine for a while, to measure it. */
TaskManager.defineTask("slow", async () => {
	note("slow-start", {});
	await new Promise((resolve) => setTimeout(resolve, 20_000));
	note("slow", {});
});

TaskManager.defineTask("fails", () => {
	throw new Error("as it should");
});
