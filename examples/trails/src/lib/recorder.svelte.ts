import { ImpactFeedbackStyle, impactAsync, notificationAsync } from "@sveltynx/haptics";
import { saveHike } from "./db.ts";
import { ascentOf, type Hike, makeHike, metersBetween, type Point } from "./hike.ts";
import { gps, type Place, type Source, simulation } from "./sources.ts";

type Status = "idle" | "recording" | "paused";

/**
 * The hike that is being recorded. There is one for the whole app and it is not part of a screen, so
 * it goes on while you look at the journal.
 */
class Recorder {
	status = $state<Status>("idle");
	points = $state.raw<Point[]>([]);
	meters = $state(0);
	/** Without the pauses. */
	seconds = $state(0);
	simulated = $state(false);

	readonly ascent = $derived(ascentOf(this.points));
	readonly here = $derived(this.points.at(-1));

	#startedAt = 0;
	#source: Source = gps;
	#watch: { stop(): void } | undefined;
	#timer: ReturnType<typeof setInterval> | undefined;
	/** The first place after a pause is where you walk on from, not a distance you walked. */
	#jumped = false;

	async start(options: { simulated: boolean }): Promise<void> {
		this.points = [];
		this.meters = 0;
		this.seconds = 0;
		this.simulated = options.simulated;
		this.#source = options.simulated ? simulation : gps;
		this.#startedAt = Date.now();
		await this.resume();
	}

	async resume(): Promise<void> {
		const { speed } = this.#source;
		const walked = this.seconds;
		const began = Date.now();
		const tick = () => {
			this.seconds = walked + ((Date.now() - began) / 1000) * speed;
		};
		this.#jumped = true;
		this.status = "recording";
		this.#timer = setInterval(tick, 1000);
		try {
			const watch = await this.#source.start((place) => {
				tick();
				this.#add(place);
			}, walked);
			// Paused before the phone's GPS answered.
			if (this.status === "recording") this.#watch = watch;
			else watch.stop();
		} catch (error) {
			this.#stop(walked ? "paused" : "idle");
			throw error;
		}
		void impactAsync(ImpactFeedbackStyle.Medium);
	}

	pause(): void {
		this.#stop("paused");
		void impactAsync(ImpactFeedbackStyle.Light);
	}

	/** Puts the hike in the journal. */
	async finish(): Promise<Hike> {
		const hour = new Date(this.#startedAt).getHours();
		const part = hour < 12 ? "Morning" : hour < 18 ? "Afternoon" : "Evening";
		const hike = makeHike(
			{
				id: crypto.randomUUID(),
				title: this.simulated ? "Simulated hike" : `${part} hike`,
				startedAt: this.#startedAt,
				simulated: this.simulated,
			},
			this.points,
		);
		await saveHike(hike);
		this.discard();
		void notificationAsync();
		return hike;
	}

	discard(): void {
		this.#stop("idle");
		this.points = [];
	}

	#stop(status: Status): void {
		clearInterval(this.#timer);
		this.#watch?.stop();
		this.#watch = undefined;
		this.status = status;
	}

	#add([latitude, longitude, elevation]: Place): void {
		const point: Point = [latitude, longitude, elevation, Math.round(this.seconds)];
		if (this.here && !this.#jumped) this.meters += metersBetween(this.here, point);
		this.#jumped = false;
		this.points = [...this.points, point];
	}
}

export const recorder = new Recorder();
