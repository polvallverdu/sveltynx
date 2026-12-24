/*
 * SwiftUI's modifiers, after Expo UI's `@expo/ui/swift-ui/modifiers`. A view takes them in an array,
 * and SwiftUI applies them in that order:
 *
 *   <Button label="Save" modifiers={[buttonStyle('glass'), controlSize('large')]} />
 */

/** One modifier, as the phone reads it. */
export interface Modifier {
	type: string;
	[option: string]: unknown;
}

/** What `modifiers` takes. Nothing, `false` and nested arrays are left out or flattened. */
export type Modifiers = readonly (Modifier | Modifiers | false | null | undefined)[];

export type Color =
	| "primary"
	| "secondary"
	| "accent"
	| "clear"
	| "white"
	| "black"
	| "red"
	| "orange"
	| "yellow"
	| "green"
	| "mint"
	| "teal"
	| "cyan"
	| "blue"
	| "indigo"
	| "purple"
	| "pink"
	| "brown"
	| "gray"
	| (string & {});

export type Alignment =
	| "center"
	| "leading"
	| "trailing"
	| "top"
	| "bottom"
	| "topLeading"
	| "topTrailing"
	| "bottomLeading"
	| "bottomTrailing";

export type Shape =
	| "capsule"
	| "circle"
	| "ellipse"
	| "rectangle"
	| { shape: "roundedRectangle"; cornerRadius: number };

export const shapes = {
	capsule: (): Shape => "capsule",
	circle: (): Shape => "circle",
	ellipse: (): Shape => "ellipse",
	rectangle: (): Shape => "rectangle",
	roundedRectangle: ({ cornerRadius }: { cornerRadius: number }): Shape => ({
		shape: "roundedRectangle",
		cornerRadius,
	}),
};

// JSON has no infinity, which `maxWidth` often is.
const sizes = (options: object) =>
	Object.fromEntries(
		Object.entries(options).map(([key, value]) => [key, value === Infinity ? "infinity" : value]),
	);

const modifier = (type: string, options: object = {}): Modifier => ({ type, ...options });

export interface Padding {
	all?: number;
	horizontal?: number;
	vertical?: number;
	top?: number;
	leading?: number;
	bottom?: number;
	trailing?: number;
}
/** Without options, the system's own padding. */
export const padding = (options: Padding = {}) => modifier("padding", options);

export interface Frame {
	width?: number;
	height?: number;
	minWidth?: number;
	idealWidth?: number;
	/** `Infinity` takes all the room there is. */
	maxWidth?: number;
	minHeight?: number;
	idealHeight?: number;
	maxHeight?: number;
	alignment?: Alignment;
}
export const frame = (options: Frame) => modifier("frame", sizes(options));

export const fixedSize = (options: { horizontal?: boolean; vertical?: boolean } = {}) =>
	modifier("fixedSize", options);
export const offset = (options: { x?: number; y?: number }) => modifier("offset", options);
export const layoutPriority = (value: number) => modifier("layoutPriority", { value });
export const zIndex = (value: number) => modifier("zIndex", { value });
export const opacity = (value: number) => modifier("opacity", { value });

export type Material = "ultraThin" | "thin" | "regular" | "thick" | "ultraThick" | "bar";
/** A color, or `{ material }` for the system's blur. */
export const background = (fill: Color | { material: Material }, shape?: Shape) =>
	modifier("background", typeof fill === "string" ? { color: fill, shape } : { ...fill, shape });
export const foregroundStyle = (color: Color) => modifier("foregroundStyle", { color });
export const tint = (color: Color | undefined) => modifier("tint", { color });

export type FontStyle =
	| "largeTitle"
	| "title"
	| "title2"
	| "title3"
	| "headline"
	| "subheadline"
	| "body"
	| "callout"
	| "footnote"
	| "caption"
	| "caption2";
export type FontWeight =
	"ultraLight" | "thin" | "light" | "regular" | "medium" | "semibold" | "bold" | "heavy" | "black";
export interface Font {
	/** One of the system's text styles, which follow the user's text size. */
	style?: FontStyle;
	/** A fixed size, in place of `style`. */
	size?: number;
	weight?: FontWeight;
	design?: "default" | "rounded" | "monospaced" | "serif";
}
export const font = (options: Font) => modifier("font", options);
export const lineLimit = (value: number | undefined) => modifier("lineLimit", { value });
export const multilineTextAlignment = (value: "leading" | "center" | "trailing") =>
	modifier("multilineTextAlignment", { value });

export const cornerRadius = (value: number) => modifier("cornerRadius", { value });
export const clipShape = (shape: Shape) => modifier("clipShape", { shape });
/** Where a tap counts. In a `plain` button, on its label: without it only what is drawn takes one. */
export const contentShape = (shape: Shape) => modifier("contentShape", { shape });
export const shadow = (options: { radius: number; x?: number; y?: number; color?: Color }) =>
	modifier("shadow", options);

export interface GlassEffect {
	variant?: "regular" | "clear";
	tint?: Color;
	/** Reacts to touches, as a glass button does. */
	interactive?: boolean;
	/** A capsule, unless you say otherwise. */
	shape?: Shape;
}
/** Liquid Glass, on iOS 26. Before that, the system's blur. */
export const glassEffect = (options: GlassEffect = {}) => modifier("glassEffect", options);
/** Names a glass shape inside a `GlassEffectContainer`, so it morphs into the one that replaces it. */
export const glassEffectID = (id: string) => modifier("glassEffectID", { id });

export type ButtonStyle =
	| "automatic"
	| "bordered"
	| "borderedProminent"
	| "borderless"
	| "plain"
	| "glass"
	| "glassProminent";
export const buttonStyle = (value: ButtonStyle) => modifier("buttonStyle", { value });
export const buttonBorderShape = (
	value: "automatic" | "capsule" | "circle" | "roundedRectangle",
	options: { cornerRadius?: number } = {},
) => modifier("buttonBorderShape", { value, ...options });
export const controlSize = (value: "mini" | "small" | "regular" | "large" | "extraLarge") =>
	modifier("controlSize", { value });
export const toggleStyle = (value: "switch" | "button") => modifier("toggleStyle", { value });
export const progressViewStyle = (value: "linear" | "circular") =>
	modifier("progressViewStyle", { value });
export const labelStyle = (value: "titleAndIcon" | "iconOnly" | "titleOnly") =>
	modifier("labelStyle", { value });
export const labelsHidden = () => modifier("labelsHidden");
export const imageScale = (value: "small" | "medium" | "large") =>
	modifier("imageScale", { value });
export const disabled = (value = true) => modifier("disabled", { value });

export const accessibilityLabel = (value: string) => modifier("accessibilityLabel", { value });
export const accessibilityHidden = (value = true) => modifier("accessibilityHidden", { value });
export const accessibilityHeading = () => modifier("accessibilityHeading");
