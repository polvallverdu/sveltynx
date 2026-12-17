import { expect, test } from "bun:test";
import { type Backend, type NativeStatus, Player, Playlist, sourcesOf } from "../src/player.js";

function fake() {
	const status: NativeStatus = {
		id: "1",
		currentTime: 0,
		duration: 3,
		playing: false,
		isLoaded: true,
		isBuffering: false,
		didJustFinish: false,
		loop: "none",
		muted: false,
		volume: 1,
		playbackRate: 1,
		currentIndex: 0,
		trackCount: 1,
		error: null,
	};
	const sent: unknown[] = [];
	const watchers = new Set<(status: NativeStatus) => void>();
	const send =
		(name: string) =>
		(...args: unknown[]) =>
			void sent.push([name, ...args]);
	const backend: Backend = {
		status: () => ({ ...status }),
		watch(changed) {
			watchers.add(changed);
			return () => watchers.delete(changed);
		},
		play: send("play"),
		pause: send("pause"),
		seekTo: async (seconds) => void sent.push(["seek", seconds]),
		set: (values) => void sent.push(values),
		replace: send("replace"),
		add: send("add"),
		removeAt: send("removeAt"),
		skipTo: send("skipTo"),
		next: send("next"),
		previous: send("previous"),
		lockScreen: send("lockScreen"),
		lockScreenMetadata: send("lockScreenMetadata"),
		remove: send("remove"),
	};
	const tell = (changes: Partial<NativeStatus>) => {
		Object.assign(status, changes);
		for (const watcher of watchers) watcher({ ...status });
	};
	return { status, sent, watchers, tell, backend, player: new Player("1", backend) };
}

test("outside an effect it asks the backend each time", () => {
	const { status, player } = fake();
	expect(player.playing).toBe(false);
	status.playing = true;
	status.currentTime = 1.5;
	expect([player.playing, player.paused, player.currentTime]).toEqual([true, false, 1.5]);
});

test("a player's status is Expo's", () => {
	const { status, player } = fake();
	status.loop = "single";
	status.muted = true;
	const { currentStatus } = player;
	expect([currentStatus.loop, currentStatus.mute, "currentIndex" in currentStatus]).toEqual([
		true,
		true,
		false,
	]);
	expect(player.loop).toBe(true);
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
		{ loop: "single" },
	]);
});

test("seeks never go before the start", async () => {
	const { sent, player } = fake();
	await player.seekTo(-4);
	expect(sent).toEqual([["seek", 0]]);
});

test("a listener gets each status until it is removed", () => {
	const { watchers, tell, player } = fake();
	const heard: boolean[] = [];
	const listening = player.addListener("playbackStatusUpdate", (status) =>
		heard.push(status.didJustFinish),
	);
	tell({ didJustFinish: true });
	listening.remove();
	expect(watchers.size).toBe(0);
	expect(heard).toEqual([true]);
});

test("a removed player says so, and removing twice is fine", () => {
	const { sent, player } = fake();
	player.remove();
	player.remove();
	expect(sent).toEqual([["remove"]]);
	expect(() => player.play()).toThrow(/removed/);
	expect(() => player.replace("a.mp3")).toThrow(/removed/);
	expect(player.playing).toBe(false);
});

test("the lock screen", () => {
	const { sent, player } = fake();
	player.setActiveForLockScreen(true, { title: "Song" }, { showSeekForward: true });
	player.updateLockScreenMetadata({ title: "Other" });
	player.clearLockScreenControls();
	expect(sent).toEqual([
		["lockScreen", true, { title: "Song" }, { showSeekForward: true }],
		["lockScreenMetadata", { title: "Other" }],
		["lockScreen", false],
	]);
});

test("a list", () => {
	const { sent, tell, backend } = fake();
	const list = new Playlist("1", backend);
	const changes: unknown[] = [];
	list.addListener("trackChanged", (change) => changes.push(change));
	list.add("b.mp3");
	list.insert({ uri: "c.mp3", headers: { a: "b" } }, 0);
	list.add(null);
	list.remove(1);
	list.next();
	list.previous();
	list.skipTo(2);
	list.loop = "all";
	list.clear();
	tell({ currentIndex: 1 });
	tell({ currentIndex: 1 });
	tell({ currentIndex: 2 });
	expect(sent).toEqual([
		["add", { uri: "b.mp3" }],
		["add", { uri: "c.mp3", headers: { a: "b" } }, 0],
		["removeAt", 1],
		["next"],
		["previous"],
		["skipTo", 2],
		{ loop: "all" },
		["replace", []],
	]);
	expect(changes).toEqual([
		{ previousIndex: 0, currentIndex: 1 },
		{ previousIndex: 1, currentIndex: 2 },
	]);
	list.destroy();
	expect(() => list.next()).toThrow(/removed/);
});

test("sources", () => {
	expect(sourcesOf([null, "a.mp3", { uri: "b.mp3", headers: { a: "b" } }, {}])).toEqual([
		{ uri: "a.mp3" },
		{ uri: "b.mp3", headers: { a: "b" } },
	]);
});
