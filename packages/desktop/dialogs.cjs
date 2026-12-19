function createDialogs({ dialog, Menu }, window, controls) {
	let active;

	function dismiss() {
		active?.close();
	}

	async function show(title, message, buttons) {
		dismiss();
		const abort = new AbortController();
		const current = { close: () => abort.abort() };
		active = current;
		const cancelId = buttons.findIndex(({ style }) => style === "cancel");
		const defaultId = buttons.findIndex(({ style }) => style !== "cancel");
		try {
			const { response } = await dialog.showMessageBox(window, {
				type: buttons.some(({ style }) => style === "destructive") ? "warning" : "none",
				message: title || message || "",
				detail: title ? (message ?? "") : "",
				buttons: buttons.map(({ text, style }) => text ?? (style === "cancel" ? "Cancel" : "OK")),
				defaultId: Math.max(defaultId, 0),
				cancelId: cancelId === -1 ? buttons.length : cancelId,
				signal: abort.signal,
			});
			return abort.signal.aborted || response >= buttons.length ? null : response;
		} finally {
			if (active === current) active = undefined;
		}
	}

	function menu(anchor, items) {
		if (!items.length) return null;
		dismiss();
		return new Promise((resolve) => {
			let selected = null;
			const popup = Menu.buildFromTemplate(
				items.map(({ text, checked, disabled }, index) => ({
					label: text,
					enabled: !disabled,
					...(checked !== undefined && { type: "checkbox", checked }),
					click: () => {
						selected = index;
					},
				})),
			);
			const current = { close: () => popup.closePopup(window) };
			active = current;
			// The anchor is in the page, and the menu opens from the window's corner: a sidebar or a
			// toolbar is between the two.
			const page = controls?.pageOrigin?.(window.getNativeWindowHandle()) ?? { x: 0, y: 0 };
			popup.popup({
				window,
				...(Number.isFinite(anchor?.left) &&
					Number.isFinite(anchor?.top) &&
					Number.isFinite(anchor?.height) && {
						x: Math.max(0, Math.round(page.x + anchor.left)),
						y: Math.max(0, Math.round(page.y + anchor.top + anchor.height)),
					}),
				callback() {
					if (active === current) active = undefined;
					resolve(selected);
				},
			});
		});
	}

	function pick(options) {
		dismiss();
		return new Promise((resolve, reject) => {
			const id = controls.presentDatePicker(
				window.getNativeWindowHandle(),
				JSON.stringify(options),
				(error, value) => {
					if (active === current) active = undefined;
					if (error) reject(new Error(error));
					else resolve(value);
				},
			);
			const current = { close: () => controls.dismissDatePicker(id) };
			active = current;
		});
	}

	const methods = new Map([
		["alert", show],
		[
			"actionSheet",
			(buttons, { title, message } = {}) => (buttons.length ? show(title, message, buttons) : null),
		],
		["menu", menu],
		["dismiss", dismiss],
	]);
	if (controls?.presentDatePicker) methods.set("pick", pick);
	return {
		close: dismiss,
		methods,
	};
}

module.exports = { createDialogs };
