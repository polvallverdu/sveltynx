const { statSync } = require("node:fs");

const fail = (code, message) => Object.assign(new Error(message), { nativeCode: code });

/**
 * The app's name, identifier, version and dates. The macOS bundle answers when it is the app's own,
 * as in a packaged app or the signed development copy, and sveltynx.config.js otherwise.
 */
function createApplication(controls, config = {}) {
	let bundle = {};
	try {
		bundle = controls?.readApplication ? JSON.parse(controls.readApplication()) : {};
	} catch (error) {
		console.error("Could not read the macOS bundle information", error);
	}
	const own = Boolean(config.id) && bundle.applicationId === config.id;
	const pick = (key, fallback) => (own && bundle[key]) || fallback || null;
	const info = {
		applicationName: pick("applicationName", config.name),
		applicationId: pick("applicationId", config.id),
		nativeApplicationVersion: pick("nativeApplicationVersion", config.version),
		nativeBuildVersion: pick(
			"nativeBuildVersion",
			config.build === undefined || config.build === null ? undefined : String(config.build),
		),
	};

	// As iOS takes the creation of the Documents folder, which an update keeps: the app's own folder.
	function installationTime() {
		const folder = config.dataDirectory;
		try {
			const { birthtimeMs, ctimeMs } = statSync(folder);
			return birthtimeMs > 0 ? birthtimeMs : ctimeMs;
		} catch {
			throw fail("ERR_APPLICATION_INSTALLATION_TIME", "Could not read the installation time");
		}
	}

	// Installing or updating a Mac app puts a new bundle in place.
	function lastUpdateTime() {
		const time = own ? (bundle.addedAt ?? bundle.createdAt) : null;
		if (typeof time !== "number") {
			throw fail("ERR_APPLICATION_LAST_UPDATE_TIME", "Could not read the time of the last update");
		}
		return time;
	}

	return {
		constants: { info },
		methods: new Map([
			["info", () => info],
			["installationTime", installationTime],
			["lastUpdateTime", lastUpdateTime],
		]),
		close() {},
	};
}

module.exports = { createApplication };
