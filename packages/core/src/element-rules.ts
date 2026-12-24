export interface Rule {
	tag: string;
	/** The names of props that the element has another name for. */
	names: Record<string, string>;
	/** What it has when nothing says otherwise. */
	defaults: Record<string, string>;
}

/** The components that are one element. `components.ts` of the kit has the types of their props. */
export const RULES: Readonly<Record<string, Rule>> = {
	View: { tag: "view", names: {}, defaults: {} },
	Text: {
		tag: "text",
		names: { maxLines: "text-maxline", selectable: "text-selection" },
		defaults: {},
	},
	Image: {
		tag: "image",
		names: { blurRadius: "blur-radius", tintColor: "tint-color", loopCount: "loop-count" },
		defaults: { mode: "aspectFill" },
	},
	ScrollView: {
		tag: "scroll-view",
		names: {
			orientation: "scroll-orientation",
			scrollEnabled: "enable-scroll",
			showsScrollBar: "scroll-bar-enable",
			upperThreshold: "upper-threshold",
			lowerThreshold: "lower-threshold",
		},
		defaults: { orientation: "vertical" },
	},
};
