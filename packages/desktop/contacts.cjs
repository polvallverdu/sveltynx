const { fileURLToPath } = require("node:url");
const { bindWindowRequest } = require("./window-module.cjs");

const methods = [
	"getPermissionsAsync",
	"requestPermissionsAsync",
	"getContactsAsync",
	"hasContactsAsync",
	"addContactAsync",
	"updateContactAsync",
	"removeContactAsync",
	"getDefaultContainerIdentifierAsync",
	"getContainersAsync",
	"getGroupsAsync",
	"createGroupAsync",
	"updateGroupNameAsync",
	"removeGroupAsync",
	"addExistingGroupToContainerAsync",
	"addExistingContactToGroupAsync",
	"removeContactFromGroupAsync",
	"writeContactToFileAsync",
	"presentContactPickerAsync",
	"presentFormAsync",
];

function createContacts(window, controls, files, notify, share) {
	const request = bindWindowRequest(window, controls.contactsRequest.bind(controls));
	const cache = fileURLToPath(files.constants.folders.cache);

	async function call(method, args) {
		const index =
			method === "addContactAsync" || method === "updateContactAsync"
				? 0
				: method === "presentFormAsync"
					? 1
					: -1;
		const contact = args[index];
		const image = contact?.image;
		if (image && typeof image === "object") {
			const parsed =
				typeof image.uri === "string" && !image.base64
					? { validatedPath: await files.readableFile(image.uri) }
					: { base64: image.base64 };
			args[index] = { ...contact, image: parsed };
		}
		return request({ method, args, cache });
	}

	const watch = controls.observeContacts?.bind(controls);
	const optional = [...(watch ? ["addListener"] : []), ...(share ? ["shareContactAsync"] : [])];
	const entry = {
		constants: { methods: [...methods, ...optional] },
		methods: new Map(methods.map((method) => [method, (...args) => call(method, args)])),
		close() {
			watch?.(null);
		},
	};
	if (watch) {
		entry.methods.set("$observe", (event, on) => {
			if (event === "onContactsChange")
				watch(on ? () => notify("Contacts.onContactsChange", null) : null);
		});
	}
	if (share) {
		entry.methods.set("shareContactAsync", async (id, message) => {
			const file = await request({ method: "writeContactToFileAsync", args: [{ id }], cache });
			if (file) await share({ file, message, mimeType: "text/vcard" });
		});
	}
	return entry;
}

module.exports = { createContacts };
