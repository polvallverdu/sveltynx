const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { createAudioApi, encoded } = require("../audio-api.cjs");
const { buildAudioApi } = require("../audio-api-build.cjs");

const audioApi = path.resolve(__dirname, "../../../modules/audio-api");
const library = path.join(audioApi, "macos", "libsveltynx-audio-api.a");

test("the page's batches go to the engine, and its bytes both ways", () => {
	const runs = [];
	const destroyed = [];
	let listener;
	const addon = {
		create(heard) {
			listener = heard;
			return "engine";
		},
		run(engine, json, bytes) {
			runs.push([engine, json, bytes && [...bytes]]);
			return json === "[]" ? ["null"] : ['{"$b":[0,2]}', Buffer.from([7, 8])];
		},
		destroy: (engine) => destroyed.push(engine),
		sampleRate: () => 44100,
	};
	const events = [];
	const module = createAudioApi({ audioApi: addon }, (name, value) => events.push([name, value]));
	assert.deepEqual(module.constants, { sampleRate: 44100 });

	const answer = module.methods.get("run")("[1]", {
		$bytes: Buffer.from([1, 2, 3]).toString("base64"),
	});
	assert.deepEqual(answer[encoded], { json: '{"$b":[0,2]}', bytes: { $bytes: "Bwg=" } });
	assert.deepEqual(module.methods.get("run")("[]", null)[encoded], { json: "null" });
	assert.deepEqual(runs, [
		["engine", "[1]", [1, 2, 3]],
		["engine", "[]", undefined],
	]);
	assert.throws(() => module.methods.get("run")(5), { nativeCode: "ERR_INVALID_ARGUMENT" });

	listener('[["p",1,true,{"$u":0}]]');
	listener('[["fn",2,{"$b":[0,1]}]]', Buffer.from([9]));
	assert.deepEqual(
		events.map(([name, value]) => [name, value[encoded]]),
		[
			["AudioApi.events", { json: '[["p",1,true,{"$u":0}]]' }],
			["AudioApi.events", { json: '[["fn",2,{"$b":[0,1]}]]', bytes: { $bytes: "CQ==" } }],
		],
	);

	module.close();
	assert.deepEqual(destroyed, ["engine"]);
	listener("[]");
	assert.equal(events.length, 2);
	assert.throws(() => module.methods.get("run")("[]"), { nativeCode: "ERR_AUDIO_API_CLOSED" });
});

test("an oscillator plays on the macOS engine and its context's time moves", {
	skip:
		process.platform !== "darwin"
			? "macOS only"
			: !fs.existsSync(library) && "run modules/audio-api/scripts/build-macos.sh first",
	timeout: 120_000,
}, async () => {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-audio-api-"));
	const output = await buildAudioApi({
		module: audioApi,
		output: path.join(folder, "audio-api.node"),
		include: path.join(path.dirname(process.execPath), "..", "include", "node"),
	});
	const events = [];
	const module = createAudioApi({ audioApi: output }, (name, value) =>
		events.push([name, JSON.parse(value[encoded].json)]),
	);
	assert.ok(module.constants.sampleRate > 0);
	const run = (...ops) => JSON.parse(module.methods.get("run")(JSON.stringify(ops))[encoded].json);
	const settled = async (promise) => {
		for (let tries = 0; tries < 100; tries++) {
			const found = events.flatMap(([, items]) => items).find((item) => item[1] === promise);
			if (found) return found;
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		throw new Error(`Promise ${promise} did not settle`);
	};
	try {
		// What `new AudioContext()`, an OscillatorNode through a silent GainNode, and `start()` send.
		run(["g", 1, "__createAudioContext", module.constants.sampleRate]);
		const resumed = run(
			["c", 2, 1, "createOscillator", {}],
			["c", 3, 1, "createGain", {}],
			["r", 4, 3, "gain"],
			["w", 4, "value", 0],
			["r", 5, 1, "destination"],
			["c", 0, 2, "connect", { $o: 3 }],
			["c", 0, 3, "connect", { $o: 5 }],
			["c", 0, 2, "start", 0],
			["c", 0, 1, "resume"],
		);
		assert.deepEqual(await settled(resumed.$p), ["p", resumed.$p, true, { $u: 0 }]);
		assert.equal(run(["r", 0, 1, "state"]), "running");
		const before = run(["r", 0, 1, "currentTime"]);
		await new Promise((resolve) => setTimeout(resolve, 500));
		const after = run(["r", 0, 1, "currentTime"]);
		assert.ok(after - before > 0.3, `currentTime went from ${before} to ${after}`);

		const closed = run(["c", 0, 1, "close"]);
		assert.deepEqual(await settled(closed.$p), ["p", closed.$p, true, { $u: 0 }]);
		assert.equal(run(["r", 0, 1, "state"]), "closed");
	} finally {
		module.close();
		fs.rmSync(folder, { recursive: true, force: true });
	}
});
