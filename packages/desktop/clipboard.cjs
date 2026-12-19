function createClipboard({ clipboard, nativeImage }, controls, notify) {
	let watcher;

	function stop() {
		clearInterval(watcher);
		watcher = undefined;
	}

	function formats() {
		const types = clipboard.availableFormats();
		const html = types.some((type) => type === "text/html" || type === "public.html");
		return {
			"plain-text":
				html || types.some((type) => type === "text/plain" || type === "public.utf8-plain-text"),
			html,
			image: types.some((type) => /^(image\/|public\.(png|jpeg|tiff)$)/.test(type)),
			url: types.some((type) => type === "text/uri-list" || type === "public.url"),
		};
	}

	function observe(event, on) {
		if (event !== "change") throw new Error("Unsupported clipboard event");
		stop();
		if (!on) return;
		let count = controls.clipboardChangeCount();
		watcher = setInterval(() => {
			const current = controls.clipboardChangeCount();
			if (current === count) return;
			count = current;
			const contentTypes = Object.entries(formats())
				.filter(([, present]) => present)
				.map(([type]) => type);
			notify("Clipboard.change", { contentTypes });
		}, 250);
		watcher.unref();
	}

	return {
		close: stop,
		methods: new Map([
			["getString", (format) => (format === "html" ? clipboard.readHTML() : clipboard.readText())],
			[
				"setString",
				(value, format) =>
					format === "html" ? clipboard.writeHTML(value) : clipboard.writeText(value),
			],
			["hasString", () => formats()["plain-text"]],
			["getUrl", () => controls.readClipboardURL()],
			["setUrl", (value) => controls.writeClipboardURL(value)],
			["hasUrl", () => formats().url],
			["hasImage", () => formats().image],
			[
				"getImage",
				(format, quality) => {
					if (format !== "png" && format !== "jpeg") throw new Error("Unsupported image format");
					const image = clipboard.readImage();
					if (image.isEmpty()) return null;
					const jpegQuality = Math.min(100, Math.max(0, Math.round(quality * 100)));
					const bytes = format === "png" ? image.toPNG() : image.toJPEG(jpegQuality);
					return {
						data: `data:image/${format};base64,${bytes.toString("base64")}`,
						size: image.getSize(),
					};
				},
			],
			[
				"setImage",
				(data) => {
					const image = nativeImage.createFromBuffer(Buffer.from(data, "base64"));
					if (image.isEmpty()) throw new Error("Unsupported clipboard image");
					clipboard.writeImage(image);
				},
			],
			["$observe", observe],
		]),
	};
}

module.exports = { createClipboard };
