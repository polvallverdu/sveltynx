// Values from @sveltynx/screen-orientation.
const UNKNOWN = 0;
const PORTRAIT_UP = 1;
const LANDSCAPE_LEFT = 3;
const DEFAULT = 0;
const ALL = 1;

function createScreenOrientation(window, notify) {
	function current() {
		const [width, height] = window.getContentSize();
		if (!(width > 0 && height > 0)) return UNKNOWN;
		return width > height ? LANDSCAPE_LEFT : PORTRAIT_UP;
	}
	function supported(lock) {
		return lock === DEFAULT || lock === ALL;
	}
	let orientation = UNKNOWN;
	let listening = false;
	function changed() {
		const next = current();
		if (next === UNKNOWN || next === orientation) return;
		orientation = next;
		notify("ScreenOrientation.change", {
			orientationLock: DEFAULT,
			orientationInfo: { orientation },
		});
	}
	function observe(event, enabled) {
		if (event !== "change" || enabled === listening) return;
		listening = enabled;
		if (enabled) {
			orientation = current();
			window.on("resize", changed);
		} else window.off("resize", changed);
	}
	function unavailable() {
		throw Object.assign(new Error("Desktop windows have no orientation lock"), {
			nativeCode: "ERR_UNSUPPORTED_ORIENTATION_LOCK",
		});
	}
	return {
		methods: new Map([
			["getOrientation", current],
			["getOrientationLock", () => DEFAULT],
			["getPlatformOrientationLock", () => null],
			["supportsOrientationLock", supported],
			[
				"lock",
				(lock) => {
					if (!supported(lock)) unavailable();
				},
			],
			["lockPlatform", unavailable],
			["$observe", observe],
		]),
		close() {
			observe("change", false);
		},
	};
}
module.exports = { createScreenOrientation };
