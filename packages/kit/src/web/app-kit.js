export const available = false;
export const hasAppKit = () => false;

const missing = (name) => () => {
	throw new Error(
		`${name} from @sveltynx/kit/app-kit needs the macOS desktop app. For one component on every platform, use @sveltynx/kit/ui.`,
	);
};

export const Button = missing("Button");
export const Checkbox = missing("Checkbox");
export const PopUpButton = missing("PopUpButton");
export const ProgressIndicator = missing("ProgressIndicator");
export const SegmentedControl = missing("SegmentedControl");
export const Sidebar = missing("Sidebar");
export const Slider = missing("Slider");
export const Switch = missing("Switch");
export const TextField = missing("TextField");
export const Toolbar = missing("Toolbar");
export const ToolbarTabs = missing("ToolbarTabs");
