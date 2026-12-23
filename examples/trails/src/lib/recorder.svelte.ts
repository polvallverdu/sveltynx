import { ImpactFeedbackStyle, impactAsync, notificationAsync } from "@sveltynx/haptics";
import { device } from "sveltynx/device";
import { keep } from "./files.ts";
import type { Hike, Point } from "./hike.ts";
import { showProgress } from "./progress.ts";
import {
	addMoment,
	beginRecording,
	currentRecording,
	discardRecording,
	finishRecording,
	type Moment,
	moments,
	pauseRecording,
	type Recording,
	resumeRecording,
	secondsAt,
	trackAfter,
} from "./recording.ts";
import { gps, simulation } from "./sources.ts";

type Status = "idle" | "recording" | "paused";

/** Milliseconds. A recording that was not seen for longer has stopped. */
const LOST = 60_000;

/**
 * Shows the hike that is being recorded, and starts and stops it. There is one for the whole app and
 * it is not part of a screen, so it goes on while you look at the journal. The hike itself is in the
 * database: this reads what is new there, as the phone may add to it with the app closed.
 */
class Recorder {
	status = $state<Status>("idle");
	points = $state.raw<Point[]>([]);
	meters = $state(0);
	ascent = $state(0);
	/** Without the pauses. */
	seconds = $state(0);
	simulated = $state(false);
	/** When it stopped without being asked to, such as when the phone ran out of battery. */
	lostAt = $state<number>();

	/** The photos and voice notes so far. */
	moments = $state.raw<Moment[]>([]);

	readonly here = $derived(this.points.at(-1));

	#recording: Recording | undefined;
	#last = 0;
	#timer: ReturnType<typeof setInterval> | undefined;

	get #source() {
		return this.simulated ? simulation : gps;
	}

	/**
	 * Finds the hike that was being recorded when the app ended. Gives true if the recording ended
	 * with it, so the hiker has to say what to do.
	 */
	async open(): Promise<boolean> {
		const recording = await currentRecording();
		if (!recording || this.status !== "idle") return false;
		this.simulated = recording.simulated;
		const goesOn = !recording.simulated && device.platform !== "web";
		if (recording.resumedAt !== null && !(goesOn && Date.now() - recording.seenAt < LOST)) {
			await this.#source.stop();
			await pauseRecording(recording.seenAt);
			this.lostAt = recording.seenAt;
		}
		await this.#show();
		return this.lostAt !== undefined;
	}

	async start(options: { simulated: boolean }): Promise<void> {
		this.#clear();
		this.simulated = options.simulated;
		await beginRecording(options.simulated);
		try {
			await this.#source.start(0, this.#arrived);
		} catch (error) {
			await this.discard();
			throw error;
		}
		await this.#show();
		void impactAsync(ImpactFeedbackStyle.Medium);
	}

	async resume(): Promise<void> {
		await this.#source.start(this.seconds, this.#arrived);
		await resumeRecording();
		this.lostAt = undefined;
		await this.#show();
		void impactAsync(ImpactFeedbackStyle.Medium);
	}

	async pause(): Promise<void> {
		await pauseRecording();
		await this.#source.stop();
		await this.#show();
		void impactAsync(ImpactFeedbackStyle.Light);
	}

	/** The clock of a simulated hike stops where its route does. */
	readonly #arrived = () => void this.pause();

	/** Pins a photo or a voice note to the place where the hiker is. */
	async add(kind: Moment["kind"], uri: string, seconds = 0): Promise<void> {
		if (!this.here) return;
		const [latitude, longitude] = this.here;
		await addMoment({ name: await keep(uri), kind, seconds, latitude, longitude });
		this.moments = await moments();
	}

	/** Puts the hike in the journal. */
	async finish(): Promise<Hike | undefined> {
		await this.#source.stop();
		const hike = await finishRecording();
		this.#clear();
		void showProgress();
		void notificationAsync();
		return hike;
	}

	async discard(): Promise<void> {
		await this.#source.stop();
		await discardRecording();
		this.#clear();
		void showProgress();
	}

	async #show(): Promise<void> {
		this.#recording = await currentRecording();
		if (!this.#recording) return;
		this.status = this.#recording.resumedAt === null ? "paused" : "recording";
		this.moments = await moments();
		await this.#update();
		clearInterval(this.#timer);
		if (this.status === "recording") this.#timer = setInterval(() => void this.#update(), 1000);
		// Without the permission to notify, the hike is recorded all the same.
		showProgress({ start: true }).catch(console.warn);
	}

	async #update(): Promise<void> {
		if (!this.#recording) return;
		this.seconds = secondsAt(this.#recording, Date.now());
		const track = await trackAfter(this.#last);
		if (!track || track.last <= this.#last) return;
		this.#last = track.last;
		this.points = [...this.points, ...track.points];
		this.meters = track.meters;
		this.ascent = track.ascent;
		// The phone's task does it for the GPS.
		if (this.simulated) showProgress().catch(console.warn);
	}

	#clear(): void {
		clearInterval(this.#timer);
		this.#recording = undefined;
		this.#last = 0;
		this.status = "idle";
		this.points = [];
		this.moments = [];
		this.meters = this.ascent = this.seconds = 0;
		this.lostAt = undefined;
	}
}

export const recorder = new Recorder();
