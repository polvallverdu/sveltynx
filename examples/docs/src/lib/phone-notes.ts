/**
 * What the playground cannot show about code, as it runs the website build: what a phone does
 * differently, and what works in a browser and not on a phone. Text only, for `Playground.astro`.
 */
import { parse } from "svelte/compiler";
import { isLynxElement } from "sveltynx/elements";
import { RULES } from "sveltynx/internal/element-rules";

export interface PhoneNotes {
	/** What is wrong on a phone, although it looks right here. */
	problems: { message: string; line: number }[];
	/** What a phone does in its own way. */
	differences: string[];
}

const HTML = new Set(["a", "button", "form", "input", "textarea"]);
const instead: Record<string, string> = { img: "<Image>", ul: "List", select: "Select" };
const TEXTS = ["p", "span", "h1", "h2", "h3", "h4", "h5", "h6", "label", "strong", "em"];

/** Directives and the like that stop the phone's build, by the type Svelte's parser gives them. */
const stops: Record<string, string> = {
	TransitionDirective: "`transition:`, `in:` and `out:`",
	AnimateDirective: "`animate:`",
	HtmlTag: "`{@html}`",
	SvelteWindow: "`<svelte:window>`",
};

const differences: [RegExp, string][] = [
	[
		/<(Button|Switch|Checkbox|Progress|Spinner|Slider)\b/,
		"Buttons, switches, checkboxes, sliders and spinners are the phone's own: Material on Android, SwiftUI on iOS.",
	],
	[
		/<List\b/,
		"The list has elements only for the rows in sight, and uses them again while you scroll.",
	],
	[
		/<a\s[^>]*href=|\bgoto\(/,
		"A link opens a native screen. The system draws the change, and its back gesture works.",
	],
	[/<Tabs\b/, "On iOS the tab bar is the system's. Each tab keeps its own screens."],
	[/<(Input|Textarea|Search|input|textarea)\b/, "Fields open the phone's keyboard."],
	[
		/@sveltynx\/dialogs|\/ui\/(Menu|DatePicker)\.svelte/,
		"Alerts, menus and pickers are the system's own.",
	],
	[/@sveltynx\/haptics/, "Haptics: the phone gives a short vibration. Most computers cannot."],
	[/<(Glass|Blur)\b/, "The blur is the system's. Before Android 12 there is only the tint."],
	[/safe-(top|bottom|left|right)|<Header\b/, "The page stays clear of the notch."],
	[/\btheme\.choice\b/, "The choice of light or dark stays when the app closes."],
];

interface Node {
	type?: string;
	name?: string;
	start?: number;
	data?: string;
	[key: string]: unknown;
}

export function phoneNotes(source: string): PhoneNotes {
	const problems: PhoneNotes["problems"] = [];
	const add = (message: string, at = 0) => {
		if (problems.some((one) => one.message === message)) return;
		problems.push({ message, line: source.slice(0, at).split("\n").length });
	};

	/** `around` is the element that text would be in. Undefined where that cannot be known. */
	const walk = (value: unknown, around: string | undefined) => {
		if (Array.isArray(value)) {
			for (const one of value) walk(one, around);
			return;
		}
		if (!value || typeof value !== "object") return;
		const node = value as Node;
		let inside = around;
		// `<View>` is `<view>` on the phone too.
		const element =
			node.type === "RegularElement"
				? node.name
				: node.type === "Component" && Object.hasOwn(RULES, node.name!)
					? RULES[node.name!]!.tag
					: undefined;
		if (element) {
			const name = element;
			if (!isLynxElement(name) && !HTML.has(name)) {
				const write = instead[name] ?? (TEXTS.includes(name) ? "<Text>" : "<View>");
				add(`A phone does not draw <${name}>. Write ${write}.`, node.start);
				return;
			}
			if (name === "svg") return;
			inside = name;
			for (const attribute of node.attributes as Node[]) {
				if (attribute.name === "onclick") {
					add("onclick does nothing on a phone. Write ontap.", attribute.start);
				}
				const known = stops[attribute.type ?? ""];
				if (known) add(`${known} stops the phone's build. Use CSS.`, attribute.start);
				if (
					attribute.type === "BindDirective" &&
					/^(client|offset)(Width|Height)$/.test(attribute.name!)
				) {
					add(`bind:${attribute.name} stops the phone's build.`, attribute.start);
				}
				if (attribute.name !== "class") continue;
				const text = JSON.stringify(attribute.value) ?? "";
				if (/[\s"](sm|md|lg|xl|2xl):/.test(text)) {
					add("Classes such as md: do nothing on a phone.", attribute.start);
				}
			}
			walk(node.fragment, inside);
			return;
		}
		if (node.type === "Component" || node.type === "SnippetBlock") inside = undefined;
		const known = stops[node.type ?? ""];
		if (known) add(`${known} stops the phone's build.`, node.start);
		const isText = node.type === "Text" ? node.data?.trim() : node.type === "ExpressionTag";
		if (isText && around !== undefined && around !== "text") {
			// Not the empty lines before it.
			const lead = node.type === "Text" ? node.data!.length - node.data!.trimStart().length : 0;
			add("A phone does not draw text outside of <Text>.", node.start! + lead);
		}
		if (node.type === "Text" || node.type === "ExpressionTag") return;
		// Blocks and components: only what they draw, not their expressions.
		for (const key of [
			"nodes",
			"fragment",
			"body",
			"fallback",
			"consequent",
			"alternate",
			"pending",
			"then",
			"catch",
		]) {
			walk(node[key], inside);
		}
	};
	const ast = parse(source, { modern: true });
	walk(ast.fragment, "");

	const script = ast.instance?.content as unknown as { start: number; end: number } | undefined;
	const found = script && /\b(document|window)\./.exec(source.slice(script.start, script.end));
	if (found) add(`A phone has no ${found[1]}.`, script.start + found.index);

	return {
		problems,
		differences: differences.filter(([test]) => test.test(source)).map(([, text]) => text),
	};
}
