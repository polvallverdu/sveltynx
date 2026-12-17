import { expect, test } from "bun:test";
import { type Backend, Player, sourceOf } from "../src/player.js";
import type { AudioStatus } from "../src/types.js";

function fake() {
	const status: AudioStatus = {
		id: "1",
		currentTime: 0,
		duration: 3,
		playing: false,
		isLoaded: true,
		isBuffering: false,
		didJustFinish: false,
		loop: false,
		mute: false,
		volume: 1,
		playbackRate: 1,
		error: null,
	};
	const sent: unknown[] = [];
	const watchers = new Set<(status: AudioStatus) => void>();
	const backend: Backend = {
		status: () => ({ ...status }),
		watch(changed) {
			watchers.add(changed);
			return () => watchers.delete(changed);
		},
		play: () => sent.push("play"),
		pause: () => sent.push("pause"),
		seekTo: async (seconds) => void sent.push(["seek", seconds]),
		set: (values) => void sent.push(values),
		replace: (uri, headers) => void sent.push(["replace", uri, headers]),
		remove: () => void sent.push("remove"),
	};
	return { status, sent, watchers, player: new Player("1", backend) };
}

test("outside an effect it asks the backend each time", () => {
	const { status, player } = fake();
	expect(player.playing).toBe(false);
	status.playing = true;
	status.currentTime = 1.5;
	expect([player.playing, player.paused, player.currentTime]).toEqual([true, false, 1.5]);
});

test("settings are kept in their range and sent", () => {
	const { sent, player } = fake();
	player.volume = 3;
	player.volume = -1;
	player.setPlaybackRate(9);
	player.muted = true;
	player.loop = true;
	expect(sent).toEqual([
		{ volume: 1 },
		{ volume: 0 },
		{ rate: 2 },
		{ muted: true },
		{ loop: true },
	]);
});

test("seeks never go before the start", async () => {
	const { sent, player } = fake();
	await player.seekTo(-4);
	expect(sent).toEqual([["seek", 0]]);
});

test("a listener gets each status until it is removed", () => {
	const { watchers, player } = fake();
	const heard: boolean[] = [];
	const listening = player.addListener("playbackStatusUpdate", (status) =>
		heard.push(status.didJustFinish),
	);
	for (const watcher of watchers) watcher({ ...player.currentStatus, didJustFinish: true });
	listening.remove();
	expect(watchers.size).toBe(0);
	expect(heard).toEqual([true]);
});

test("a removed player says so, and removing twice is fine", () => {
	const { sent, player } = fake();
	player.remove();
	player.remove();
	expect(sent).toEqual(["remove"]);
	expect(() => player.play()).toThrow(/removed/);
	expect(() => player.replace("a.mp3")).toThrow(/removed/);
	expect(player.playing).toBe(false);
});

test("sources", () => {
	expect(sourceOf(null)).toEqual({ uri: null });
	expect(sourceOf("a.mp3")).toEqual({ uri: "a.mp3" });
	expect(sourceOf({ uri: "a.mp3", headers: { a: "b" } })).toEqual({
		uri: "a.mp3",
		headers: { a: "b" },
	});
});
