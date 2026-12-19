import { device } from "sveltynx/device";

// The Windows host registers each WinUI 3 control as an element, once the Windows App Runtime starts.
const tags = {
	Button: "native-winui-button",
	TextBox: "native-winui-text-box",
	PasswordBox: "native-winui-password-box",
	CheckBox: "native-winui-check-box",
	ToggleSwitch: "native-winui-toggle-switch",
	ComboBox: "native-winui-combo-box",
	DropDownButton: "native-winui-drop-down-button",
	SelectorBar: "native-winui-selector-bar",
	Slider: "native-winui-slider",
	ProgressBar: "native-winui-progress",
	ProgressRing: "native-winui-progress",
	DatePicker: "native-winui-date-picker",
	NumberBox: "native-winui-number-box",
	ColorPicker: "native-winui-color-picker",
	Separator: "native-winui-separator",
	HyperlinkButton: "native-winui-hyperlink",
	Expander: "native-winui-expander",
	ContextMenu: "native-winui-context-menu",
	ListView: "native-winui-list-view",
	ContentDialog: "native-winui-content-dialog",
	NavigationView: "native-winui-navigation-view",
};

/** Whether the window draws this WinUI control: the Windows desktop host. */
export function hasWinUI(name) {
	return device.platform === "desktop" && device.hasDesktopElement(tags[name]);
}

export const available = hasWinUI("Button");

export function requireWinUI(name) {
	if (!hasWinUI(name)) {
		throw new Error(
			`${name} from @sveltynx/kit/win-ui needs the Windows desktop host with the Windows App Runtime. For one component on every platform, use @sveltynx/kit/ui.`,
		);
	}
}

/** About how wide WinUI draws a line of Segoe UI Variable at 14 pixels. */
export function textWidth(text) {
	return Math.ceil(String(text ?? "").length * 7.4);
}

export { actionIds } from "./appkit-context.js";
