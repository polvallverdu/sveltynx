/**
 * Templates: what a widget or a Live Activity looks like, with places for its data. The layout
 * function gets placeholders instead of values, so the phone can draw it again with new data and no
 * JavaScript: from the app, from a timeline, or from a server's push.
 */

/** Around a placeholder's path inside a text. Characters for private use, which text does not have. */
export const OPEN = "";
export const CLOSE = "";
const PATH = Symbol("sveltynx.path");

declare const brand: unique symbol;
/** A prop of the layout: it stands for the value, which comes later. */
export interface Placeholder<T> {
	readonly [brand]: T;
	toString(): string;
}
/** What a placeholder of a list gives `each`. */
export interface ListPlaceholder<T> extends Placeholder<T[]> {
	readonly length: Placeholder<number>;
}
export type Placeholders<T> = [T] extends [readonly (infer Item)[]]
	? ListPlaceholder<Item>
	: [T] extends [Date]
		? Placeholder<T>
		: [T] extends [Record<string, unknown>]
			? Placeholder<T> & { readonly [K in keyof T]-?: Placeholders<T[K]> }
			: Placeholder<T>;
/** A value now, or one that the data gives later. */
export type Value<T> = T | Placeholder<T>;

/** A placeholder whose path is `path`: `title`, `order.status`, or `$0.name` for an item of `each`. */
export function placeholder<T>(path: string): Placeholders<T> {
	const marker = () => `${OPEN}${path}${CLOSE}`;
	return new Proxy(Object.create(null), {
		get(_, key) {
			if (key === PATH) return path;
			if (key === "toJSON") return () => ({ $: path });
			if (key === Symbol.toPrimitive || key === "toString") return marker;
			// Not a promise, not iterable, and nothing else that JavaScript looks for by itself.
			if (typeof key === "symbol" || key === "then") return undefined;
			return placeholder(path ? `${path}.${key}` : key);
		},
		has: () => false,
		ownKeys: () => [],
	}) as Placeholders<T>;
}

const pathOf = (value: unknown): string | undefined =>
	(typeof value === "object" || typeof value === "function") && value !== null
		? ((value as Record<symbol, unknown>)[PATH] as string | undefined)
		: undefined;

/** Whether a value is a placeholder of the layout's data. */
export const isPlaceholder = (value: unknown): boolean => pathOf(value) !== undefined;

/** A color: `#rrggbb`, `#rrggbbaa`, one for light and one for dark, or a name the phone knows. */
export type Color =
	| `#${string}`
	| { light: string; dark: string }
	| "primary"
	| "secondary"
	| "accent"
	| "background"
	| "clear"
	| "white"
	| "black"
	| "gray"
	| "red"
	| "orange"
	| "yellow"
	| "green"
	| "blue"
	| "purple"
	| "pink";

export type Size = number | "fill";

export interface Style {
	/** Space inside, in points: all sides, `[vertical, horizontal]`, or each side. */
	padding?:
		| number
		| [number, number]
		| { top?: number; bottom?: number; start?: number; end?: number };
	background?: Value<Color>;
	/** Rounded corners, in points. */
	radius?: number;
	width?: Size;
	height?: Size;
	/** Takes the space left in its row or column. */
	grow?: boolean;
	/** Opens this link of the app when tapped, such as `myapp://orders/12`. */
	link?: Value<string>;
}

export interface StackStyle extends Style {
	/** Space between the children, in points. */
	spacing?: number;
	/** Where the children go across: left to right in a column, top to bottom in a row. */
	align?: "start" | "center" | "end";
}

export interface TextStyle extends Style {
	/** In points. */
	size?: number;
	weight?: "regular" | "medium" | "semibold" | "bold";
	color?: Value<Color>;
	align?: "start" | "center" | "end";
	/** At most this many lines. */
	lines?: number;
	design?: "default" | "monospaced" | "rounded";
}

export interface ImageStyle extends Style {
	/** `contain` shows all of it, `cover` fills the box. */
	fit?: "contain" | "cover";
}

export interface ProgressStyle extends Style {
	color?: Value<Color>;
	track?: Value<Color>;
}

export interface TimerStyle extends TextStyle {
	/** `timer` counts like a clock, 4:59; `relative` says it in words, 5 min. */
	style?: "timer" | "relative";
}

/** An element, as the phone gets it. */
export type Node =
	| ({ t: "column" | "row" | "stack"; c: Node[] } & StackStyle)
	| ({ t: "text"; v: string } & TextStyle)
	| ({ t: "image"; v: Value<string> } & ImageStyle)
	| { t: "spacer"; size?: number }
	| ({ t: "progress"; v: Value<number> } & ProgressStyle)
	| ({ t: "timer"; v: Value<number | string | Date> } & TimerStyle)
	| { t: "when"; if: unknown; yes: Node | null; no: Node | null }
	| { t: "each"; of: unknown; as: number; do: Node };

/** A child: an element, nothing, or `false` from `&&`. */
export type Child = Node | null | undefined | false;

const children = (list: Child[]): Node[] => list.filter((child): child is Node => !!child);

/** Children one above the other. */
export const column = (style: StackStyle | Child[] = {}, list: Child[] = []): Node =>
	Array.isArray(style)
		? { t: "column", c: children(style) }
		: { t: "column", ...style, c: children(list) };

/** Children side by side. */
export const row = (style: StackStyle | Child[] = {}, list: Child[] = []): Node =>
	Array.isArray(style)
		? { t: "row", c: children(style) }
		: { t: "row", ...style, c: children(list) };

/** Children on top of each other, the last one in front. */
export const stack = (style: StackStyle | Child[] = {}, list: Child[] = []): Node =>
	Array.isArray(style)
		? { t: "stack", c: children(style) }
		: { t: "stack", ...style, c: children(list) };

/** Text. A template literal can hold placeholders: `` text(`${props.count} left`) ``. */
export const text = (content: Value<string | number>, style: TextStyle = {}): Node => ({
	t: "text",
	...style,
	v: String(content),
});

/** A picture from a `file://` address in `sharedDirectory`. */
export const image = (src: Value<string>, style: ImageStyle = {}): Node => ({
	t: "image",
	...style,
	v: src,
});

/** Empty space: as much as there is, or `size` points. */
export const spacer = (size?: number): Node =>
	size === undefined ? { t: "spacer" } : { t: "spacer", size };

/** A bar, filled from 0 to 1. */
export const progress = (value: Value<number>, style: ProgressStyle = {}): Node => ({
	t: "progress",
	...style,
	v: value,
});

/**
 * A time that counts by itself, without updates: down to a date in the future, up from one in the
 * past. A date, an ISO text or milliseconds since 1970.
 */
export const timer = (date: Value<number | string | Date>, style: TimerStyle = {}): Node => ({
	t: "timer",
	...style,
	v: date instanceof Date ? date.getTime() : date,
});

/**
 * One element or the other, by a prop. A placeholder has no value yet, so `props.done ? a : b`
 * cannot work: this is chosen when the phone draws it. False are `false`, `0`, `""`, `null`, an
 * empty list and a missing prop.
 */
export const when = (condition: unknown, then: Child, otherwise: Child = null): Node => ({
	t: "when",
	if: condition,
	yes: then || null,
	no: otherwise || null,
});

let depth = 0;
/** An element for each item of a list prop. Inside, `item` is a placeholder too. */
export function each<Item>(
	list: ListPlaceholder<Item> | Placeholder<Item[]>,
	draw: (item: Placeholders<Item>) => Child,
): Node {
	const as = depth++;
	try {
		const node = draw(placeholder<Item>(`$${as}`));
		return { t: "each", of: list, as, do: node || { t: "spacer", size: 0 } };
	} finally {
		depth--;
	}
}

/** The template as text, with each placeholder as `{"$": path}`. */
export const serialize = (template: unknown): string => JSON.stringify(template);

// What follows is how the phone fills a template in. Kotlin and Swift do the same, and the tests
// check this one.

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

function lookup(path: string, props: Json, scope: Record<string, Json>): Json {
	const [first = "", ...rest] = path.split(".");
	let value: Json | undefined = first.startsWith("$")
		? scope[first]
		: (props as Record<string, Json>)?.[first];
	for (const key of rest) {
		if (value === null || typeof value !== "object") return null;
		value = Array.isArray(value)
			? key === "length"
				? value.length
				: value[Number(key)]
			: value[key];
	}
	return value ?? null;
}

/** How a value reads in a text: whole numbers without a point, others with at most two places. */
export function format(value: Json): string {
	if (value === null) return "";
	if (typeof value === "number")
		return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
	if (typeof value === "object") return JSON.stringify(value);
	return String(value);
}

export const truthy = (value: Json): boolean => (Array.isArray(value) ? value.length > 0 : !!value);

const MARKERS = new RegExp(`${OPEN}([^${CLOSE}]*)${CLOSE}`, "g");

/** The template with the data put in: no placeholders, `when` or `each` are left. */
export function resolve(template: Json, props: Json, scope: Record<string, Json> = {}): Json {
	if (typeof template === "string") {
		return template.includes(OPEN)
			? template.replace(MARKERS, (_, path: string) => format(lookup(path, props, scope)))
			: template;
	}
	if (template === null || typeof template !== "object") return template;
	if (Array.isArray(template)) {
		return template.flatMap((item) => {
			const done = resolve(item, props, scope);
			const isNode = typeof item === "object" && item !== null && !Array.isArray(item);
			const spreads = isNode && (item.t === "each" || item.t === "when");
			return spreads && Array.isArray(done) ? done : done === null ? [] : [done];
		});
	}
	const keys = Object.keys(template);
	if (keys.length === 1 && typeof template.$ === "string") return lookup(template.$, props, scope);
	if (template.t === "when") {
		const chosen = truthy(resolve(template.if as Json, props, scope)) ? template.yes : template.no;
		return chosen === undefined ? null : resolve(chosen, props, scope);
	}
	if (template.t === "each") {
		const list = resolve(template.of as Json, props, scope);
		if (!Array.isArray(list)) return [];
		return list.map((item) =>
			resolve(template.do as Json, props, { ...scope, [`$${template.as}`]: item }),
		);
	}
	return Object.fromEntries(keys.map((key) => [key, resolve(template[key] as Json, props, scope)]));
}
