/*
 * Jetpack Compose's modifiers, after Expo UI's `@expo/ui/jetpack-compose/modifiers`. A view takes
 * them in an array, and Compose applies them in that order:
 *
 *   <Text modifiers={[padding({ all: 16 }), background('primaryContainer', shapes.roundedCorner(12))]}>
 *
 * Sizes are in dp. A color is a CSS color, or the name of one of Material's roles, such as
 * `primaryContainer`, which follows the theme.
 */

/** One modifier, as the phone reads it. */
export interface Modifier {
	type: string;
	[option: string]: unknown;
}

/** What `modifiers` takes. Nothing, `false` and nested arrays are left out or flattened. */
export type Modifiers = readonly (Modifier | Modifiers | false | null | undefined)[];

/** A CSS color, or one of Material's roles. */
export type Color =
	| "primary"
	| "onPrimary"
	| "primaryContainer"
	| "onPrimaryContainer"
	| "secondary"
	| "onSecondary"
	| "secondaryContainer"
	| "onSecondaryContainer"
	| "tertiary"
	| "onTertiary"
	| "tertiaryContainer"
	| "onTertiaryContainer"
	| "error"
	| "onError"
	| "errorContainer"
	| "onErrorContainer"
	| "background"
	| "onBackground"
	| "surface"
	| "onSurface"
	| "surfaceVariant"
	| "onSurfaceVariant"
	| "surfaceContainerLowest"
	| "surfaceContainerLow"
	| "surfaceContainer"
	| "surfaceContainerHigh"
	| "surfaceContainerHighest"
	| "outline"
	| "outlineVariant"
	| "transparent"
	| (string & {});

export type Shape =
	| "circle"
	| "rectangle"
	| {
			type: "roundedCorner";
			radius?: number;
			topStart?: number;
			topEnd?: number;
			bottomStart?: number;
			bottomEnd?: number;
	  };

/** Where a view sits in a `Box`. In a `Row` it is `top`, `center` or `bottom`, and in a `Column` `start`, `center` or `end`. */
export type Alignment =
	| "topStart"
	| "topCenter"
	| "topEnd"
	| "centerStart"
	| "center"
	| "centerEnd"
	| "bottomStart"
	| "bottomCenter"
	| "bottomEnd"
	| "top"
	| "bottom"
	| "start"
	| "end";

export const shapes = {
	circle: "circle" as const,
	rectangle: "rectangle" as const,
	/** One radius for every corner, or one for each. */
	roundedCorner: (
		radius:
			| number
			| { topStart?: number; topEnd?: number; bottomStart?: number; bottomEnd?: number },
	): Shape => ({ type: "roundedCorner", ...(typeof radius === "number" ? { radius } : radius) }),
};

const set = (type: string, options: object = {}): Modifier => {
	const modifier: Modifier = { type };
	for (const [name, value] of Object.entries(options))
		if (value !== undefined) modifier[name] = value;
	return modifier;
};

export interface Padding {
	all?: number;
	horizontal?: number;
	vertical?: number;
	start?: number;
	top?: number;
	end?: number;
	bottom?: number;
}

/** A number is every side. */
export const padding = (value: number | Padding): Modifier =>
	set("padding", typeof value === "number" ? { all: value } : value);
export const size = (width: number, height: number = width): Modifier =>
	set("size", { width, height });
export const width = (value: number): Modifier => set("width", { value });
export const height = (value: number): Modifier => set("height", { value });
export const fillMaxWidth = (fraction?: number): Modifier => set("fillMaxWidth", { fraction });
export const fillMaxHeight = (fraction?: number): Modifier => set("fillMaxHeight", { fraction });
export const fillMaxSize = (fraction?: number): Modifier => set("fillMaxSize", { fraction });
export const wrapContentWidth = (alignment?: "start" | "center" | "end"): Modifier =>
	set("wrapContentWidth", { alignment });
export const wrapContentHeight = (alignment?: "top" | "center" | "bottom"): Modifier =>
	set("wrapContentHeight", { alignment });
export const defaultMinSize = (options: { minWidth?: number; minHeight?: number }): Modifier =>
	set("defaultMinSize", options);
/** Its share of the room that is left in a `Row` or a `Column`. */
export const weight = (value = 1, fill = true): Modifier => set("weight", { value, fill });
/** Where it sits in the `Row`, `Column` or `Box` around it. */
export const align = (alignment: Alignment): Modifier => set("align", { alignment });
export const background = (color: Color, shape?: Shape): Modifier =>
	set("background", { color, shape });
export const border = (width: number, color: Color, shape?: Shape): Modifier =>
	set("border", { width, color, shape });
export const clip = (shape: Shape): Modifier => set("clip", { shape });
export const shadow = (elevation: number, shape?: Shape): Modifier =>
	set("shadow", { elevation, shape });
export const alpha = (value: number): Modifier => set("alpha", { value });
export const rotate = (degrees: number): Modifier => set("rotate", { degrees });
export const offset = (x: number, y: number): Modifier => set("offset", { x, y });
export const zIndex = (value: number): Modifier => set("zIndex", { value });
/** Makes any view a button, with Material's ripple. */
export const clickable = (handler: () => void, options: { enabled?: boolean } = {}): Modifier =>
	set("clickable", { handler, ...options });
export const testTag = (tag: string): Modifier => set("testTag", { tag });
/** What a screen reader says of it. */
export const semantics = (options: { contentDescription: string }): Modifier =>
	set("semantics", options);
