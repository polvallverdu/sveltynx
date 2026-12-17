export const available = false;

const missing = (name) => () => {
	throw new Error(
		`${name} from @sveltynx/kit/swift-ui needs iOS. For one component on every platform, use @sveltynx/kit/ui.`,
	);
};

export const Button = missing("Button");
export const Divider = missing("Divider");
export const GlassEffectContainer = missing("GlassEffectContainer");
export const Group = missing("Group");
export const Host = missing("Host");
export const HStack = missing("HStack");
export const Image = missing("Image");
export const Label = missing("Label");
export const Menu = missing("Menu");
export const ProgressView = missing("ProgressView");
export const Slider = missing("Slider");
export const Spacer = missing("Spacer");
export const TabBar = missing("TabBar");
export const Text = missing("Text");
export const Toggle = missing("Toggle");
export const VStack = missing("VStack");
export const ZStack = missing("ZStack");
export const TextField = missing("TextField");
