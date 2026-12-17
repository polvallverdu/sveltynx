export const available = false;

const missing = (name) => () => {
	throw new Error(
		`${name} from @sveltynx/kit/swift-ui needs iOS. For a cross-platform control, use \`sveltynx add\`.`,
	);
};

export const Button = missing("Button");
export const Host = missing("Host");
export const ProgressView = missing("ProgressView");
export const TabBar = missing("TabBar");
export const Text = missing("Text");
export const Toggle = missing("Toggle");
