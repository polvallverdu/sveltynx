function createLocalization(controls, publish) {
	let value = controls.readLocalization();
	let timer;

	function stop() {
		clearInterval(timer);
		timer = undefined;
	}

	function refresh() {
		const fresh = controls.readLocalization();
		if (fresh === value) return;
		const snapshot = JSON.parse(fresh);
		value = fresh;
		publish(snapshot);
	}

	function observe(event, enabled) {
		if (event !== "change") throw new Error("Unsupported localization event");
		stop();
		if (!enabled) return;
		refresh();
		timer = setInterval(() => {
			try {
				refresh();
			} catch (error) {
				console.error("Could not refresh the desktop locale", error);
			}
		}, 1000);
		timer.unref();
	}

	return {
		initial: JSON.parse(value),
		methods: new Map([["$observe", observe]]),
		close: stop,
	};
}

module.exports = { createLocalization };
