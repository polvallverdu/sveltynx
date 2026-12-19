export const available = false;
export const hasAppKit = () => false;

const missing = (name) => () => {
	throw new Error(
		`${name} from @sveltynx/kit/app-kit needs the macOS desktop app. For one component on every platform, use @sveltynx/kit/ui.`,
	);
};

export const Alert = missing("Alert");
export const Button = missing("Button");
export const Checkbox = missing("Checkbox");
export const ColorWell = missing("ColorWell");
export const ContextMenu = missing("ContextMenu");
export const DatePicker = missing("DatePicker");
export const Disclosure = missing("Disclosure");
export const Form = missing("Form");
export const FormRow = missing("FormRow");
export const Label = missing("Label");
export const LevelIndicator = missing("LevelIndicator");
export const Link = missing("Link");
export const Popover = missing("Popover");
export const PopUpButton = missing("PopUpButton");
export const ProgressIndicator = missing("ProgressIndicator");
export const SecureTextField = missing("SecureTextField");
export const Section = missing("Section");
export const SegmentedControl = missing("SegmentedControl");
export const Separator = missing("Separator");
export const Sheet = missing("Sheet");
export const Sidebar = missing("Sidebar");
export const Slider = missing("Slider");
export const Stepper = missing("Stepper");
export const Switch = missing("Switch");
export const Table = missing("Table");
export const TextField = missing("TextField");
export const Toolbar = missing("Toolbar");
export const ToolbarTabs = missing("ToolbarTabs");
