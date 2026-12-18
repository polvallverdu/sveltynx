function createKeepAwake(controls) {
	const tags = new Set();
	let assertion;

	function activate(tag) {
		if (assertion === undefined) assertion = controls.keepDisplayAwake();
		tags.add(tag);
	}

	function deactivate(tag) {
		if (!tags.has(tag)) return;
		if (tags.size === 1) release();
		tags.delete(tag);
	}

	function release() {
		if (assertion === undefined) return;
		controls.allowDisplaySleep(assertion);
		assertion = undefined;
	}

	return {
		close: release,
		methods: new Map([
			["activate", activate],
			["deactivate", deactivate],
		]),
	};
}

const patterns = new Map([
	["light", 0],
	["soft", 0],
	["medium", 0],
	["rigid", 0],
	["heavy", 0],
	["selection", 2],
	["success", 1],
	["warning", 0],
	["error", 0],
]);

function createHaptics(controls) {
	return {
		close() {},
		methods: new Map([
			[
				"vibrate",
				(style) => {
					const pattern = patterns.get(style);
					if (pattern === undefined) throw new Error("Unsupported haptic feedback style");
					controls.performHaptic(pattern);
				},
			],
		]),
	};
}

module.exports = { createKeepAwake, createHaptics };
