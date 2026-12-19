// @sveltynx/audio-api (the Web Audio API) on the desktop host: as ios/AudioApiModule.swift, the page's
// batches of operations go to the engine, here in audio-api.node (macos/audio-api.mm), and what settles
// later comes back as "events".

/** Marks a value that already has its bytes as `{ $bytes }`, for native.cjs to say so to the page. */
const encoded = Symbol.for("sveltynx.desktop.encoded");

/** What the page reads: the JSON, and the bytes only when there are some. */
function message(json, bytes) {
	return bytes?.length
		? { json, bytes: { $bytes: Buffer.from(bytes).toString("base64") } }
		: { json };
}

function bytesOf(value) {
	if (value == null) return undefined;
	if (typeof value?.$bytes === "string") return Buffer.from(value.$bytes, "base64");
	if (value instanceof Uint8Array) return value;
	throw Object.assign(new TypeError("Expected the operations' bytes"), {
		nativeCode: "ERR_INVALID_ARGUMENT",
	});
}

function createAudioApi({ audioApi }, notify) {
	const addon = typeof audioApi === "string" ? require(audioApi) : audioApi;
	let engine;
	let closed = false;
	const started = () => {
		if (closed)
			throw Object.assign(new Error("The audio engine is closed"), {
				nativeCode: "ERR_AUDIO_API_CLOSED",
			});
		engine ??= addon.create((json, bytes) => {
			if (!closed) notify("AudioApi.events", { [encoded]: message(json, bytes) });
		});
		return engine;
	};
	// The page's operations come synchronously through the host's SveltynxDesktopSync module, which
	// uses this engine, so it is there before the first.
	started();
	return {
		constants: { sampleRate: addon.sampleRate() },
		methods: new Map([
			[
				"run",
				(json, bytes) => {
					if (typeof json !== "string") {
						throw Object.assign(new TypeError("Expected the operations as JSON"), {
							nativeCode: "ERR_INVALID_ARGUMENT",
						});
					}
					const [answer, answerBytes] = addon.run(started(), json, bytesOf(bytes));
					return { [encoded]: message(answer, answerBytes) };
				},
			],
			["sampleRate", () => addon.sampleRate()],
			["$observe", () => undefined],
		]),
		close() {
			closed = true;
			if (engine) addon.destroy(engine);
			engine = undefined;
		},
	};
}

module.exports = { createAudioApi, encoded };
