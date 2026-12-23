/// <reference types="bun" />
import { Database } from "bun:sqlite";
import { beforeEach, expect, mock, setSystemTime, test } from "bun:test";
import type { Hike } from "./hike.ts";

// The journal's database, as far as a recording needs it.
const sqlite = new Database(":memory:");
sqlite.exec(`
	CREATE TABLE recording (id INTEGER PRIMARY KEY, startedAt, simulated, walked, resumedAt, seenAt);
	CREATE TABLE track (id INTEGER PRIMARY KEY, latitude, longitude, elevation, seconds, meters, ascent, low);
	CREATE TABLE moment (name, kind, seconds, latitude, longitude);
`);
const db = {
	getFirstAsync: async (sql: string) => sqlite.query(sql).get(),
	getAllAsync: async (sql: string, ...values: number[]) => sqlite.query(sql).all(...values),
	runAsync: async (sql: string, ...values: number[]) => sqlite.query(sql).run(...values),
	execAsync: async (sql: string) => sqlite.exec(sql),
	withTransactionAsync: (work: () => Promise<void>) => work(),
};
const journal: Hike[] = [];
mock.module("./db.ts", () => ({
	database: async () => db,
	insert: async (_: unknown, hike: Hike) => void journal.push(hike),
}));
mock.module("./files.ts", () => ({ forget() {} }));

const { addPlaces, beginRecording, currentRecording, finishRecording, pauseRecording } =
	await import("./recording.ts");
const { resumeRecording, secondsAt } = await import("./recording.ts");

const START = 1_000_000;
const at = (seconds: number) => setSystemTime(START + seconds * 1000);
const walkTo = (step: number, seconds: number) => {
	at(seconds);
	const time = START + seconds * 1000;
	return addPlaces([{ latitude: 41 + step / 10_000, longitude: 2, elevation: 100, time }]);
};
const clock = async () => {
	const recording = await currentRecording();
	return recording ? secondsAt(recording, Date.now()) : 0;
};

beforeEach(async () => {
	journal.length = 0;
	at(0);
});

test("a hike takes as long as the clock said, with a rest at its end", async () => {
	await beginRecording(false);
	await walkTo(0, 1);
	await walkTo(10, 100);
	// Sits down, so there is no new place.
	at(700);
	await pauseRecording();
	at(900);
	const shown = await clock();
	const hike = await finishRecording();
	expect(shown).toBe(700);
	expect(hike?.seconds).toBe(shown);
	expect(hike?.meters).toBeCloseTo(111, 0);
	expect(journal).toHaveLength(1);
});

test("a pause does not count", async () => {
	await beginRecording(false);
	await walkTo(0, 1);
	await walkTo(10, 100);
	await pauseRecording();
	at(400);
	await resumeRecording();
	await walkTo(20, 500);
	await pauseRecording();
	const shown = await clock();
	expect(shown).toBe(200);
	expect((await finishRecording())?.seconds).toBe(shown);
});

test("a simulated hike's clock runs sixty times as fast", async () => {
	await beginRecording(true);
	await walkTo(0, 1);
	await walkTo(10, 10);
	at(12);
	await pauseRecording();
	const shown = await clock();
	expect(shown).toBe(720);
	expect((await finishRecording())?.seconds).toBe(shown);
});
