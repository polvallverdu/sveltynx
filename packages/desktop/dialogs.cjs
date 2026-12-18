function createDialogs({ dialog, Menu }, window) {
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

	function menu(_element, items) {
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
			popup.popup({
				window,
				callback() {
					if (active === current) active = undefined;
					resolve(selected);
				},
			});
		});
	}

	return {
		close: dismiss,
		methods: new Map([
			["alert", show],
			[
				"actionSheet",
				(buttons, { title, message } = {}) =>
					buttons.length ? show(title, message, buttons) : null,
			],
			["menu", menu],
			["dismiss", dismiss],
		]),
	};
}

module.exports = { createDialogs };
