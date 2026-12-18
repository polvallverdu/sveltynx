function createNetwork(controls, notify) {
	const read = () => JSON.parse(controls.readNetwork());
	const state = ({ type, connected }) => ({
		type,
		isConnected: connected,
		isInternetReachable: connected,
	});
	let previous;
	let timer;

	function close() {
		clearInterval(timer);
		timer = undefined;
	}

	function refresh() {
		const current = read();
		const changed =
			!previous ||
			current.type !== previous.type ||
			current.connected !== previous.connected ||
			current.ip !== previous.ip;
		previous = current;
		if (changed) notify("Network.change", state(current));
	}

	function observe(event, enabled) {
		if (event !== "change") throw new Error("Unsupported network event");
		close();
		if (!enabled) return;
		previous = undefined;
		refresh();
		timer = setInterval(() => {
			try {
				refresh();
			} catch (error) {
				console.error("Could not refresh macOS network state", error);
			}
		}, 1000);
		timer.unref();
	}

	return {
		methods: new Map([
			["state", () => state(read())],
			["ip", () => read().ip],
			["$observe", observe],
		]),
		close,
	};
}

module.exports = { createNetwork };
