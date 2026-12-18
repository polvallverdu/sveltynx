const { createHash } = require("node:crypto");
const { readdirSync, readFileSync, statSync } = require("node:fs");
const { basename, dirname, join } = require("node:path");

const fail = (code, message) => Object.assign(new Error(message), { nativeCode: code });
const hash = (content) => createHash("sha256").update(content).digest("hex");

/** The files of the bundle folder, by their path in it, sorted as `packages/cli/src/updates.ts` does. */
function list(folder) {
	return readdirSync(folder)
		.sort()
		.flatMap((name) => {
			const file = join(folder, name);
			if (!statSync(file).isDirectory()) return [[name, file]];
			return list(file).map(([inner, path]) => [`${name}/${inner}`, path]);
		});
}

/** The ID that `describeBundle` gives the same files: the SHA-256 of each, then of all. */
function describe(bundle) {
	const folder = dirname(bundle);
	const files = Object.fromEntries(
		list(folder)
			.filter(([name]) => name !== "update.json")
			.map(([name, file]) => [name, hash(readFileSync(file))]),
	);
	if (!files[basename(bundle)]) throw new Error("The bundle is not in its folder");
	return { id: hash(JSON.stringify(files)), createdAt: Math.round(statSync(bundle).mtimeMs) };
}

/**
 * The desktop host loads the bundle it was built or packaged with. It reports which one is on the
 * screen and can start it again, as `reloadAsync` does. The website publishes updates only for the
 * Android and iOS runtimes, so checking and fetching fail as in an iOS app without updates.
 */
function createUpdates(window, globalProps, config = {}) {
	let shown = null;
	try {
		if (config.bundle) shown = describe(config.bundle);
	} catch (error) {
		console.error("Could not describe the desktop bundle", error);
	}
	const about = {
		isEnabled: false,
		updateId: shown?.id ?? null,
		createdAt: shown?.createdAt ?? null,
		runtimeVersion: null,
		isEmbeddedLaunch: true,
		isEmergencyLaunch: false,
	};
	const disabled = () => {
		throw fail(
			"ERR_UPDATES_DISABLED",
			"The desktop app has no updates from its website yet. It runs the bundle it was built with",
		);
	};
	let closed = false;

	function reload() {
		if (!config.bundle) throw fail("ERR_UPDATES_RELOAD", "The desktop host has no bundle to load");
		// After the bridge has answered, so the page that asked gets its reply.
		setImmediate(() => {
			if (closed) return;
			if (!window.loadFile(config.bundle, { globalProps })) {
				console.error(`Lynxtron could not reload ${config.bundle}`);
			}
		});
		return null;
	}

	return {
		constants: { about },
		methods: new Map([
			["about", () => about],
			["check", disabled],
			["fetch", disabled],
			["reload", reload],
		]),
		close() {
			closed = true;
		},
	};
}

module.exports = { createUpdates, describe };
