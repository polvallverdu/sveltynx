import { expect, test } from "bun:test";
import { activityTemplate, propsText, widgetTemplate } from "../src/build.js";
import {
	CLOSE,
	column,
	each,
	isPlaceholder,
	OPEN,
	placeholder,
	progress,
	resolve,
	row,
	spacer,
	text,
	timer,
	when,
} from "../src/template.js";

type Order = {
	title: string;
	count: number;
	done: boolean;
	items: { name: string; tags: string[] }[];
	eta: number;
};

test("a placeholder becomes its path in JSON and in text", () => {
	const props = placeholder<Order>("");
	expect(JSON.stringify(props.title)).toBe('{"$":"title"}');
	expect(`${props.count} left`).toBe(`${OPEN}count${CLOSE} left`);
	expect(isPlaceholder(props.items)).toBe(true);
	expect(isPlaceholder("title")).toBe(false);
	// Not a promise: await gives the placeholder itself.
	expect((props as unknown as { then?: unknown }).then).toBeUndefined();
});

test("fills a template in with the data", () => {
	const props = placeholder<Order>("");
	const template = JSON.parse(
		JSON.stringify(
			column({ padding: 8, link: `app://orders/${props.title}` }, [
				text(`${props.count} left of ${props.title}`, { weight: "bold" }),
				when(props.done, text("Done"), progress(props.count)),
				false,
				spacer(),
			]),
		),
	);
	expect(resolve(template, { title: "Pizza", count: 0.4567, done: false })).toEqual({
		t: "column",
		padding: 8,
		link: "app://orders/Pizza",
		c: [
			{ t: "text", weight: "bold", v: "0.46 left of Pizza" },
			{ t: "progress", v: 0.4567 },
			{ t: "spacer" },
		],
	});
	const done = resolve(template, { title: "Pizza", count: 3, done: true }) as { c: unknown[] };
	expect(done.c[1]).toEqual({ t: "text", v: "Done" });
});

test("repeats each item, also inside another list", () => {
	const props = placeholder<Order>("");
	const template = JSON.parse(
		JSON.stringify(
			column([
				text(`${props.items.length} items`),
				each(props.items, (item) =>
					row([text(item.name), each(item.tags, (tag) => text(`#${tag}`))]),
				),
				when(
					props.done,
					each(props.items, (item) => text(item.name)),
				),
			]),
		),
	);
	const items = [
		{ name: "a", tags: ["x", "y"] },
		{ name: "b", tags: [] },
	];
	expect(resolve(template, { items, done: true })).toEqual({
		t: "column",
		c: [
			{ t: "text", v: "2 items" },
			{
				t: "row",
				c: [
					{ t: "text", v: "a" },
					{ t: "text", v: "#x" },
					{ t: "text", v: "#y" },
				],
			},
			{ t: "row", c: [{ t: "text", v: "b" }] },
			{ t: "text", v: "a" },
			{ t: "text", v: "b" },
		],
	});
	// A missing list is an empty one, and a missing value an empty text.
	expect(resolve(template, {})).toEqual({ t: "column", c: [{ t: "text", v: " items" }] });
});

test("false things hide the first element", () => {
	const template = JSON.parse(
		JSON.stringify(when(placeholder<{ x: unknown }>("").x, text("yes"), text("no"))),
	);
	for (const x of [false, 0, "", null, []])
		expect(resolve(template, { x })).toEqual({ t: "text", v: "no" });
	for (const x of [true, 1, "a", [1], {}])
		expect(resolve(template, { x })).toEqual({ t: "text", v: "yes" });
});

test("a widget has a template for each family, and the layout can choose by it", () => {
	const template = JSON.parse(
		widgetTemplate<Order>((props, { family }) =>
			family === "accessoryInline"
				? text(props.title)
				: family === "systemSmall"
					? null
					: column([timer(props.eta)]),
		),
	);
	expect(Object.keys(template)).toEqual([
		"systemSmall",
		"systemMedium",
		"systemLarge",
		"accessoryCircular",
		"accessoryRectangular",
		"accessoryInline",
	]);
	expect(template.systemSmall).toBeNull();
	expect(template.accessoryInline).toEqual({ t: "text", v: `${OPEN}title${CLOSE}` });
	expect(template.systemMedium).toEqual({ t: "column", c: [{ t: "timer", v: { $: "eta" } }] });
});

test("a Live Activity keeps its parts and Android's notification", () => {
	const template = JSON.parse(
		activityTemplate<{ status: string; progress: number }>((props) => ({
			banner: text(props.status),
			minimal: null,
			android: { title: props.status, progress: props.progress, icon: "ic_box" },
		})),
	);
	expect(template).toEqual({
		banner: { t: "text", v: `${OPEN}status${CLOSE}` },
		minimal: null,
		android: { title: { $: "status" }, progress: { $: "progress" }, icon: "ic_box" },
	});
	expect(resolve(template.android, { status: "Out", progress: 1 })).toEqual({
		title: "Out",
		progress: 1,
		icon: "ic_box",
	});
});

test("Android's notification ends at a date of the props, and stays without one", () => {
	type Rest = { dismissAt?: Date };
	const { android } = JSON.parse(
		activityTemplate<Rest>(({ dismissAt }) => ({
			banner: text("Rest"),
			android: { title: "Rest", dismissAt },
		})),
	);
	const shown = (props: Rest) => resolve(android, JSON.parse(propsText(props)));
	expect(shown({ dismissAt: new Date(5000) })).toEqual({
		title: "Rest",
		dismissAt: "1970-01-01T00:00:05.000Z",
	});
	expect(shown({})).toEqual({ title: "Rest", dismissAt: null });
});

test("a timer takes a date as milliseconds", () => {
	expect(timer(new Date(5000))).toEqual({ t: "timer", v: 5000 });
});
