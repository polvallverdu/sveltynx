/**
 * The hike that is being recorded. It lives in the database and not in a variable, so the task that
 * records with the app closed can add to it, and nothing is lost if the app ends.
 */
import { database, insert } from "./db.ts";
import { forget } from "./files.ts";
import {
	type Hike,
	makeHike,
	metersBetween,
	type Photo,
	type Point,
	type VoiceNote,
	type Walked,
	walk,
} from "./hike.ts";

export interface Recording {
	/** Milliseconds, as are the other times. */
	startedAt: number;
	simulated: boolean;
	/** Seconds up to the last pause. */
	walked: number;
	/** Nothing while it is paused. */
	resumedAt: number | null;
	/** When it last did anything. A recording that was not seen for a while has stopped. */
	seenAt: number;
}

export interface Place {
	latitude: number;
	longitude: number;
	elevation: number;
	time: number;
}

/** A photo or a voice note, at the place where the hiker was. */
export interface Moment {
	name: string;
	kind: "photo" | "voice";
	/** The length of a voice note. */
	seconds: number;
	latitude: number;
	longitude: number;
}

type Row = Omit<Recording, "simulated"> & { simulated: number };
type TrackRow = Walked & {
	id: number;
	latitude: number;
	longitude: number;
	elevation: number;
	seconds: number;
};

/** How many times as fast as it is walked a simulated hike goes. */
export const SPEED = 60;
/** Meters. A phone that lies still seems to move by less than this. */
const REAL_STEP = 4;

export async function currentRecording(): Promise<Recording | undefined> {
	const db = await database();
	const row = await db.getFirstAsync<Row>("SELECT * FROM recording");
	return row ? { ...row, simulated: row.simulated === 1 } : undefined;
}

export function secondsAt({ walked, resumedAt, simulated }: Recording, time: number): number {
	if (resumedAt === null) return walked;
	return walked + (Math.max(0, time - resumedAt) / 1000) * (simulated ? SPEED : 1);
}

export async function beginRecording(simulated: boolean): Promise<void> {
	const db = await database();
	await discardRecording();
	const now = Date.now();
	await db.runAsync(
		"INSERT INTO recording VALUES (1, ?, ?, 0, ?, ?)",
		now,
		simulated ? 1 : 0,
		now,
		now,
	);
}

export async function pauseRecording(at = Date.now()): Promise<void> {
	const recording = await currentRecording();
	if (!recording) return;
	const db = await database();
	const walked = secondsAt(recording, at);
	await db.runAsync("UPDATE recording SET walked = ?, resumedAt = NULL, seenAt = ?", walked, at);
}

export async function resumeRecording(): Promise<void> {
	const db = await database();
	const now = Date.now();
	await db.runAsync("UPDATE recording SET resumedAt = ?, seenAt = ?", now, now);
}

const pointOf = ({ latitude, longitude, elevation, seconds }: TrackRow): Point => [
	latitude,
	longitude,
	elevation,
	seconds,
];

const lastRow = async () =>
	(await database()).getFirstAsync<TrackRow>("SELECT * FROM track ORDER BY id DESC LIMIT 1");

/** Adds the places where the phone was. Each row knows how far the walk is there. */
export async function addPlaces(places: readonly Place[]): Promise<void> {
	const recording = await currentRecording();
	const { resumedAt } = recording ?? {};
	if (!recording || !resumedAt) return;
	const db = await database();
	const last = await lastRow();
	let before = last && pointOf(last);
	let walked: Walked | null = last;
	for (const { latitude, longitude, elevation, time } of places) {
		// The phone may start with a place it knew from before.
		if (time < resumedAt) continue;
		const point: Point = [latitude, longitude, elevation, secondsAt(recording, time)];
		if (before && metersBetween(before, point) < REAL_STEP) continue;
		walked =
			before && walked ? walk(walked, before, point) : { meters: 0, ascent: 0, low: elevation };
		before = point;
		await db.runAsync(
			`INSERT INTO track (latitude, longitude, elevation, seconds, meters, ascent, low)
				VALUES (?, ?, ?, ?, ?, ?, ?)`,
			...point,
			walked.meters,
			walked.ascent,
			walked.low,
		);
	}
	await db.runAsync("UPDATE recording SET seenAt = ?", Date.now());
}

export interface Track extends Pick<Walked, "meters" | "ascent"> {
	points: Point[];
	/** What to ask for the points after these with. */
	last: number;
}

/** What was walked since the point `after`. Nothing if there is nothing new. */
export async function trackAfter(after: number): Promise<Track | undefined> {
	const db = await database();
	const rows = await db.getAllAsync<TrackRow>(
		"SELECT * FROM track WHERE id > ? ORDER BY id",
		after,
	);
	const end = rows.at(-1);
	return end && { points: rows.map(pointOf), last: end.id, meters: end.meters, ascent: end.ascent };
}

export async function progress(): Promise<Pick<Walked, "meters" | "ascent">> {
	return (await lastRow()) ?? { meters: 0, ascent: 0 };
}

export async function addMoment({
	name,
	kind,
	seconds,
	latitude,
	longitude,
}: Moment): Promise<void> {
	const db = await database();
	await db.runAsync(
		"INSERT INTO moment VALUES (?, ?, ?, ?, ?)",
		name,
		kind,
		seconds,
		latitude,
		longitude,
	);
}

export async function moments(): Promise<Moment[]> {
	const db = await database();
	return db.getAllAsync<Moment>("SELECT * FROM moment ORDER BY rowid");
}

/** Puts the hike in the journal. */
export async function finishRecording(): Promise<Hike | undefined> {
	const recording = await currentRecording();
	const track = await trackAfter(0);
	if (!recording || !track) return undefined;
	const { startedAt, simulated } = recording;
	const found = await moments();
	const photos = found
		.filter(({ kind }) => kind === "photo")
		.map(({ name, latitude, longitude }): Photo => ({ name, latitude, longitude, caption: "" }));
	const notes = found
		.filter(({ kind }) => kind === "voice")
		.map(
			({ name, seconds, latitude, longitude }): VoiceNote => ({
				name,
				seconds,
				latitude,
				longitude,
			}),
		);
	const hour = new Date(startedAt).getHours();
	const part = hour < 12 ? "Morning" : hour < 18 ? "Afternoon" : "Evening";
	const title = simulated ? "Simulated hike" : `${part} hike`;
	// The clock also counts a rest at the end, where the hiker sent no new place.
	const seconds = secondsAt(recording, Date.now());
	const last = track.points.at(-1);
	const rest: Point[] = last && seconds > last[3] ? [[last[0], last[1], last[2], seconds]] : [];
	const hike = makeHike({ id: crypto.randomUUID(), title, startedAt, simulated, photos, notes }, [
		...track.points,
		...rest,
	]);
	const db = await database();
	await db.withTransactionAsync(async () => {
		await insert(db, hike);
		await clear();
	});
	return hike;
}

/** Throws it away, with its photos and voice notes. */
export async function discardRecording(): Promise<void> {
	for (const { name } of await moments()) forget(name);
	await clear();
}

async function clear(): Promise<void> {
	const db = await database();
	await db.execAsync("DELETE FROM recording; DELETE FROM track; DELETE FROM moment");
}
