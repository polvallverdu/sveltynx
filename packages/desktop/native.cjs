const { createAppleAuthentication } = require("./apple-authentication.cjs");
const { createApplication } = require("./application.cjs");
const { createAudioApi, encoded } = require("./audio-api.cjs");
const { createAudio } = require("./audio.cjs");
const { createBrightness } = require("./brightness.cjs");
const { createBrowser } = require("./browser.cjs");
const { createCalendar } = require("./calendar.cjs");
const { createCamera } = require("./camera.cjs");
const { createClipboard } = require("./clipboard.cjs");
const { createContacts } = require("./contacts.cjs");
const { createCrypto, createWebCrypto } = require("./crypto.cjs");
const { createDialogs } = require("./dialogs.cjs");
const { createFileSystem } = require("./file-system.cjs");
const { createGoogleSignIn } = require("./google-sign-in.cjs");
const { createImagePicker } = require("./image-picker.cjs");
const { createLocalAuthentication } = require("./local-authentication.cjs");
const { createLocalization } = require("./localization.cjs");
const { createLocation } = require("./location.cjs");
const { createNotifications } = require("./notifications.cjs");
const { createMailComposer } = require("./mail-composer.cjs");
const { createNetwork } = require("./network.cjs");
const { createHaptics, createKeepAwake } = require("./power.cjs");
const { createScreenOrientation } = require("./screen-orientation.cjs");
const { createSecureStore } = require("./secure-store.cjs");
const { createSensors } = require("./sensors.cjs");
const { createSharing } = require("./sharing.cjs");
const { registerShell } = require("./shell.cjs");
const { createSpeech } = require("./speech.cjs");
const { createSQLite } = require("./sqlite.cjs");
const { createBattery, createDevice } = require("./system.cjs");
const { createUpdates } = require("./updates.cjs");

const { createVideo } = require("./video.cjs");

const channel = "sveltynx:module";

function registerNativeModules(lynx, window, controls, globalProps = {}, config = {}) {
	const notify = (name, value, snapshot) => {
		window.sendGlobalEvent("sveltynx:module-event", {
			name,
			data: value?.[encoded] ? { value: value[encoded], bytes: true } : { value },
			...(snapshot && { snapshot }),
		});
	};
	const modules = new Map([
		["Dialogs", createDialogs(lynx, window, controls)],
		["WebCrypto", createWebCrypto()],
		["Crypto", createCrypto(controls)],
		["ScreenOrientation", createScreenOrientation(window, notify)],
	]);
	globalProps.desktopConstants ??= {};
	const constants = globalProps.desktopConstants;
	const application = createApplication(controls, config);
	constants.Application = application.constants;
	modules.set("Application", application);
	modules.set("Sensors", createSensors());
	const updates = createUpdates(window, globalProps, config);
	constants.Updates = updates.constants;
	modules.set("Updates", updates);
	if (config.bundle) {
		const fileSystem = createFileSystem(window, controls, config);
		controls?.configureCameraView?.(
			window.getNativeWindowHandle(),
			fileSystem.constants.folders.cache,
			config.scanner !== false,
			JSON.stringify({ libraries: config.frameProcessors ?? [] }),
		);
		if (controls?.audioRequest) {
			constants.Audio = {
				backgroundPlayback: config.backgroundPlayback === true,
				recording: config.recording === true && Boolean(controls.audioRecorderRequest),
			};
			modules.set("Audio", createAudio(controls, fileSystem, config, notify));
		}
		if (controls?.videoRequest) {
			constants.Video = {
				isPictureInPictureSupported: controls.videoCanPictureInPicture(),
				cacheSize: 0,
			};
			modules.set("Video", createVideo(controls, fileSystem, config, notify));
		}
		constants.FileSystem = fileSystem.constants;
		modules.set("FileSystem", fileSystem);
		if (config.mailComposer && controls?.mailRequest) {
			const composer = createMailComposer(window, controls, fileSystem);
			constants.MailComposer = composer.constants;
			modules.set("MailComposer", composer);
		}
		if (config.notifications && controls?.notificationRequest) {
			modules.set("Notifications", createNotifications(window, controls, fileSystem, notify));
		}
		if (controls?.scanBarcodes && controls.imagePicker) {
			modules.set("Camera", createCamera(controls, fileSystem, config));
		}
		if (controls?.pickFiles && controls.imagePicker) {
			modules.set("ImagePicker", createImagePicker(controls, fileSystem, window));
		}
		const sharing = controls?.showSharing ? createSharing(window, controls, fileSystem) : undefined;
		if (sharing) {
			constants.Sharing = sharing.constants;
			modules.set("Sharing", sharing);
		}
		if (controls?.contactsRequest) {
			const contacts = createContacts(
				window,
				controls,
				fileSystem,
				notify,
				sharing?.methods.get("share"),
			);
			constants.Contacts = contacts.constants;
			modules.set("Contacts", contacts);
		}
	}
	if (config.audioApi) {
		const audioApi = createAudioApi(config, notify);
		constants.AudioApi = audioApi.constants;
		modules.set("AudioApi", audioApi);
	}
	if (config.sqlite) {
		const sqlite = createSQLite(config, notify);
		constants.SQLite = sqlite.constants;
		modules.set("SQLite", sqlite);
	}
	if (controls) {
		if (controls.windowBrightness)
			modules.set("Brightness", createBrightness(window, controls, notify));
		if (controls.storeReviewUrl) {
			constants.StoreReview = { storeUrl: controls.storeReviewUrl() };
			modules.set("StoreReview", {
				methods: new Map([
					["isAvailable", () => controls.canRequestStoreReview()],
					["requestReview", () => controls.requestStoreReview()],
				]),
				close() {},
			});
		}
		if (controls.locationRequest) modules.set("Location", createLocation(window, controls, notify));
		if (controls.speechRequest) modules.set("Speech", createSpeech(window, controls, notify));
		if (controls.calendarRequest) {
			const calendar = createCalendar(window, controls);
			constants.Calendar = calendar.constants;
			modules.set("Calendar", calendar);
		}
		modules.set("Clipboard", createClipboard(lynx, controls, notify));
		modules.set("Haptics", createHaptics(controls));
		modules.set("KeepAwake", createKeepAwake(controls));
		if (controls.openBrowserWindow) {
			const scheme = config.scheme ?? config.id ?? "sveltynx";
			constants.WebBrowser = { scheme };
			const browser = createBrowser(window, controls, scheme);
			modules.set("WebBrowser", browser);
			const keychain =
				controls.keychainRequest && config.id ? createSecureStore(controls, config.id) : undefined;
			const own = { keychainService: "sveltynx-google-sign-in" };
			modules.set(
				"GoogleSignIn",
				createGoogleSignIn({
					openAuthSession: browser.methods.get("openAuthSession"),
					store: keychain && {
						get: (key) => keychain.methods.get("get")(key, own),
						set: (key, value) => keychain.methods.get("set")(key, value, own),
						delete: (key) => keychain.methods.get("delete")(key, own),
					},
				}),
			);
		}
		if (controls.appleAuthenticationRequest) {
			modules.set("AppleAuthentication", createAppleAuthentication(window, controls, notify));
		}
		if (controls.localAuthentication) {
			modules.set("LocalAuthentication", createLocalAuthentication(window, controls));
		}
		if (controls.keychainRequest && config.id) {
			const store = createSecureStore(controls, config.id);
			constants.SecureStore = store.constants;
			modules.set("SecureStore", store);
		}
		const device = createDevice(controls);
		constants.Device = device.constants;
		modules.set("Device", device);
		modules.set("Battery", createBattery(controls, notify));
		modules.set("Network", createNetwork(controls, notify));
		const localization = createLocalization(controls, (values) => {
			constants.Localization = values;
			globalProps.locale = values.locales[0].languageTag;
			window.setGlobalProps(globalProps);
			notify("Localization.change", null, { module: "Localization", values });
		});
		constants.Localization = localization.initial;
		globalProps.locale = localization.initial.locales[0].languageTag;
		modules.set("Localization", localization);
	}

	lynx.lynxBridge.handle(channel, async (_event, request) => {
		const { module, method, args } = request ?? {};
		const entry = modules.get(module);
		const invoke = entry?.methods.get(method);
		if (!invoke || !Array.isArray(args)) {
			return {
				error: {
					code: entry ? "ERR_METHOD_MISSING" : "ERR_MODULE_MISSING",
					message: `Desktop native method ${module}.${method} is unavailable`,
				},
			};
		}
		try {
			const value = await invoke(...args);
			if (value?.[encoded]) return { value: value[encoded], bytes: true };
			if (Buffer.isBuffer(value))
				return { value: { $bytes: value.toString("base64") }, bytes: true };
			if (typeof value === "string" && value.includes("\0")) {
				return { value: { $text: value.split("\0") }, bytes: true };
			}
			return { value: value ?? null };
		} catch (error) {
			return {
				error: {
					code: error.nativeCode ?? "ERR_DESKTOP_MODULE",
					message: String(error.message ?? error),
				},
			};
		}
	});

	window.once("closed", () => {
		for (const entry of modules.values()) entry.close();
		lynx.lynxBridge.removeHandler(channel);
	});

	return [...modules.keys()];
}

module.exports = { registerNativeModules, registerShell };
