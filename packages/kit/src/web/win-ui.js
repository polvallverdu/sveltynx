export const available = false;
export const hasWinUI = () => false;
export const fluentColors = () => ({});

const missing = (name) => () => {
	throw new Error(
		`${name} from @sveltynx/kit/win-ui needs the Windows desktop app. For one component on every platform, use @sveltynx/kit/ui.`,
	);
};

export const Button = missing("Button");
export const TextBox = missing("TextBox");
export const PasswordBox = missing("PasswordBox");
export const CheckBox = missing("CheckBox");
export const ToggleSwitch = missing("ToggleSwitch");
export const ComboBox = missing("ComboBox");
export const DropDownButton = missing("DropDownButton");
export const SelectorBar = missing("SelectorBar");
export const Slider = missing("Slider");
export const ProgressBar = missing("ProgressBar");
export const ProgressRing = missing("ProgressRing");
export const DatePicker = missing("DatePicker");
export const NavigationView = missing("NavigationView");
export const NumberBox = missing("NumberBox");
export const ColorPicker = missing("ColorPicker");
export const Separator = missing("Separator");
export const HyperlinkButton = missing("HyperlinkButton");
export const Expander = missing("Expander");
export const ContextMenu = missing("ContextMenu");
export const ListView = missing("ListView");
export const ContentDialog = missing("ContentDialog");
export const Flyout = missing("Flyout");
