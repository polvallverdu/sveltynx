/** The recording on the lock screen of an iPhone, and in the notifications of Android. */
import {
	column,
	createLiveActivity,
	isAvailable,
	row,
	spacer,
	text,
	timer,
	when,
} from "@sveltynx/widgets";
import { clock, height, inWords, liveDistance } from "./format.ts";
import { currentRecording, progress, secondsAt } from "./recording.ts";

const YELLOW = "#ffcb05";

interface Progress {
	distance: string;
	status: string;
	/** What a clock that started then shows now. Empty while it stands still. */
	since: string;
	/** What it shows then. */
	time: string;
}

const activity = createLiveActivity<Progress>("Recording", (now) => {
	const time = (size: number) => {
		const style = { size, weight: "semibold", lines: 1, align: "end" } as const;
		return when(now.since, timer(now.since, style), text(now.time, style));
	};
	const distance = (size: number) => text(now.distance, { size, weight: "bold", color: YELLOW });
	const status = text(now.status, { color: "secondary" });
	return {
		banner: column({ padding: 16, spacing: 4 }, [
			row({ spacing: 8 }, [
				text(now.distance, { size: 24, weight: "bold", lines: 1 }),
				spacer(),
				time(24),
			]),
			status,
		]),
		compactLeading: distance(14),
		compactTrailing: time(14),
		minimal: distance(11),
		expandedLeading: distance(24),
		expandedTrailing: time(24),
		expandedBottom: status,
		android: {
			title: now.distance,
			text: now.status,
			shortText: now.distance,
			timer: now.since,
			color: YELLOW,
			// Android asks for a notification while an app follows the phone. One is enough.
			replaces: "location",
		},
	};
});

/** Shows how far the hike is, and nothing when there is none. Only a screen can `start` it. */
export async function showProgress({ start = false } = {}): Promise<void> {
	if (!isAvailable) return;
	const [shown] = activity.getInstances();
	const recording = await currentRecording();
	if (!recording) return shown?.end("immediate");
	const { meters, ascent } = await progress();
	const now = Date.now();
	const seconds = secondsAt(recording, now);
	const isPaused = recording.resumedAt === null;
	const climbed = `${inWords(height(ascent))} up`;
	const props: Progress = {
		distance: inWords(liveDistance(meters)),
		status: isPaused ? `Paused, ${climbed}` : climbed,
		// A simulated hike's clock runs faster than this one can.
		since: isPaused || recording.simulated ? "" : new Date(now - seconds * 1000).toISOString(),
		time: clock(seconds),
	};
	if (shown) await shown.update(props);
	else if (start) await activity.start(props, "trails://record");
}
