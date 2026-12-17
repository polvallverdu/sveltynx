export const available = false;

const missing = (name) => () => {
	throw new Error(
		`${name} from @sveltynx/kit/swift-ui needs iOS. For one component on every platform, use @sveltynx/kit/ui.`,
	);
};

export const Alert = missing("Alert");
export const BottomSheet = missing("BottomSheet");
export const Button = missing("Button");
export const ColorPicker = missing("ColorPicker");
export const ConfirmationDialog = missing("ConfirmationDialog");
export const ContextMenu = missing("ContextMenu");
export const ControlGroup = missing("ControlGroup");
export const DatePicker = missing("DatePicker");
export const DisclosureGroup = missing("DisclosureGroup");
export const Divider = missing("Divider");
export const Form = missing("Form");
export const Gauge = missing("Gauge");
export const GlassEffectContainer = missing("GlassEffectContainer");
export const Group = missing("Group");
export const Host = missing("Host");
export const HStack = missing("HStack");
export const Image = missing("Image");
export const Label = missing("Label");
export const LazyHStack = missing("LazyHStack");
export const LazyVStack = missing("LazyVStack");
export const Link = missing("Link");
export const List = missing("List");
export const Menu = missing("Menu");
export const Picker = missing("Picker");
export const Popover = missing("Popover");
export const ProgressView = missing("ProgressView");
export const ScrollView = missing("ScrollView");
export const Section = missing("Section");
export const SecureField = missing("SecureField");
export const Slider = missing("Slider");
export const Spacer = missing("Spacer");
export const Stepper = missing("Stepper");
export const SwipeActions = missing("SwipeActions");
export const TabBar = missing("TabBar");
export const Text = missing("Text");
export const TextField = missing("TextField");
export const Toggle = missing("Toggle");
export const VStack = missing("VStack");
export const ZStack = missing("ZStack");
