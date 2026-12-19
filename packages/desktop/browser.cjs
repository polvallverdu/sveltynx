function createBrowser(window, controls, scheme) {
	function open(url, options, auth = false, redirect) {
		return new Promise((resolve, reject) => {
			controls.openBrowserWindow(
				window.getNativeWindowHandle(),
				JSON.stringify({ url, options, auth, redirect, scheme }),
				(error, result) => {
					if (error) reject(new Error(error));
					else resolve(JSON.parse(result));
				},
			);
		});
	}

	return {
		methods: new Map([
			["openBrowser", (url, options) => open(url, options)],
			["openAuthSession", (url, redirect, options) => open(url, options, true, redirect)],
			["dismissBrowser", () => controls.closeBrowserWindow(false)],
			["dismissAuthSession", () => controls.closeBrowserWindow(true)],
			["pendingAuthSession", () => null],
			["browsers", () => ({ browserPackages: [], servicePackages: [] })],
			["warmUp", () => null],
			["mayInitWithUrl", () => null],
			["coolDown", () => null],
		]),
		close() {
			controls.closeBrowserWindow(false);
			controls.closeBrowserWindow(true);
		},
	};
}

module.exports = { createBrowser };
