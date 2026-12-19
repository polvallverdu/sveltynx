const { bindWindowRequest } = require("./window-module.cjs");

function createNotifications(window, controls, fileSystem, notify) {
	const request = bindWindowRequest(window, controls.notificationRequest.bind(controls));
	let closed = false;
	controls.notificationEvents((error, result) => {
		if (closed || error) return;
		const { name, data } = JSON.parse(result);
		notify(`Notifications.${name}`, data);
	});
	const names = [
		"getPermissions",
		"requestPermissions",
		"nextDate",
		"scheduled",
		"cancel",
		"cancelAll",
		"presented",
		"dismiss",
		"dismissAll",
		"getBadge",
		"setBadge",
		"categories",
		"setCategory",
		"deleteCategory",
		"lastResponse",
		"clearResponse",
		"pushToken",
		"unregister",
		"handle",
		"$observe",
	];
	const methods = new Map(names.map((method) => [method, (...args) => request({ method, args })]));
	methods.set("schedule", async (identifier, content, trigger) => {
		const { image, attachments, ...fields } = content;
		try {
			if (image) fields.image = await fileSystem.readableFile(image);
			if (attachments) {
				fields.attachments = await Promise.all(
					attachments.map(async (attachment) => ({
						...attachment,
						url: await fileSystem.readableFile(attachment.url),
					})),
				);
			}
		} catch (error) {
			throw Object.assign(new Error(error.message, { cause: error }), {
				nativeCode: "ERR_NOTIFICATIONS_FAILED_TO_SCHEDULE",
			});
		}
		return request({ method: "schedule", args: [identifier, fields, trigger] });
	});
	return {
		methods,
		close() {
			closed = true;
			controls.notificationEvents(null);
		},
	};
}

module.exports = { createNotifications };
