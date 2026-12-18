import { device } from "sveltynx/device";

// The macOS host registers each AppKit view as an element, so an older or other desktop host lacks them.
const tags = {
	Button: "sveltynx-desktop-button",
	TextField: "sveltynx-desktop-text-field",
	Checkbox: "sveltynx-desktop-checkbox",
	Switch: "sveltynx-desktop-switch",
	SegmentedControl: "native-appkit-segmented-control",
	PopUpButton: "native-appkit-pop-up-button",
	Slider: "native-appkit-slider",
	ProgressIndicator: "native-appkit-progress-indicator",
	Sidebar: "native-appkit-sidebar",
	Toolbar: "native-appkit-toolbar",
	ToolbarTabs: "native-appkit-toolbar-tabs",
	DatePicker: "native-appkit-date-picker",
	Stepper: "native-appkit-stepper",
	ColorWell: "native-appkit-color-well",
	LevelIndicator: "native-appkit-level-indicator",
	Separator: "native-appkit-separator",
	SecureTextField: "native-appkit-secure-text-field",
	Link: "native-appkit-link",
	Label: "native-appkit-label",
	Disclosure: "native-appkit-disclosure",
	ContextMenu: "native-appkit-context-menu",
	Table: "native-appkit-table",
	Alert: "native-appkit-alert",
};

/** Whether the window draws this AppKit view: the macOS desktop host. */
export function hasAppKit(name) {
	return device.platform === "desktop" && device.hasDesktopElement(tags[name]);
}

export const available = hasAppKit("Button");

export function requireAppKit(name) {
	if (!hasAppKit(name)) {
		throw new Error(
			`${name} from @sveltynx/kit/app-kit needs the macOS desktop host. For one component on every platform, use @sveltynx/kit/ui.`,
		);
	}
}

/** About how wide AppKit draws a line of the system font at 13 points. */
export function textWidth(text) {
	return Math.ceil(String(text ?? "").length * 7.2);
}

/** Gives each item with a function an id, as the window answers with one. */
export function actionIds(items, prefix = "") {
	const found = new Map();
	const name = (list, path) =>
		list.map((item, index) => {
			const id = item.id ?? `${path}${index}`;
			if (item.onPress) found.set(id, item.onPress);
			const { onPress, menu, ...rest } = item;
			return { ...rest, id, ...(menu && { menu: name(menu, `${id}.`) }) };
		});
	return { items: name(items, prefix), found };
}
