import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { behindKnob } from "../src/native/knob.js";
import { barItems } from "../src/native/tab.js";
import theme from "../src/theme.js";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const css = read("src/controls.css");
const selectors = [...css.matchAll(/^([^\s@/*}][^{]*) \{$/gm)].map(
	([, selector]) => selector ?? "",
);

test("the look of a control is one class, which any class of the app can win over", () => {
	expect(selectors.length).toBeGreaterThan(50);
	for (const selector of selectors)
		expect(selector).toMatch(/^\.sveltynx-[\w-]+(:active|:focus)?$/);
});

test("every class of a drawn control has a look", () => {
	const known = new Set(selectors.map((selector) => selector.replace(/^\.|:active$/g, "")));
	for (const file of readdirSync(new URL("../src/drawn", import.meta.url))) {
		for (const [name] of read(`src/drawn/${file}`).matchAll(/sveltynx-[\w-]+/g)) {
			// `sveltynx-button-{variant}` ends in what it is given.
			if (!name.endsWith("-") && !known.has(name))
				throw new Error(`${file} has ${name}, which controls.css does not`);
		}
	}
});

test("the colors for an app without a theme are the CLI's zinc", () => {
	const zinc = JSON.parse(read("../cli/themes/zinc.json"));
	for (const scheme of ["light", "dark"] as const)
		expect(zinc[scheme]).toMatchObject(theme[scheme]);
	const used = readdirSync(new URL("../src/native", import.meta.url))
		.filter((name) =>
			/^(Button|Checkbox|Header|Progress|Segments|Select|Spinner|Switch|Tabs)\.svelte$/.test(name),
		)
		.map((name) => read(`src/native/${name}`))
		.concat(read("src/native/theme.js"))
		.flatMap((code) => [
			...code.matchAll(/\b(?:c|colors\(\))(?:\.(\w+)|\['([\w-]+)'\]|\["([\w-]+)"\])/g),
		])
		.map(([, plain, single, double]) => plain ?? single ?? double ?? "");
	expect(used.length).toBeGreaterThan(20);
	for (const name of used) expect(Object.keys(theme.light)).toContain(name);
});

test("a control that was copied into an app before still finds what it imports", () => {
	for (const side of ["native", "web"]) {
		const ui = read(`src/${side}/ui.js`);
		for (const name of ["NavigationBar", "Picker"]) expect(ui).toContain(`as ${name} }`);
		const components = read(`src/${side}/components.js`);
		for (const name of ["Blur", "Icon", "TabHost", "BackHandler"])
			expect(components).toContain(`as ${name} }`);
		expect(components).toContain("design");
	}
	expect(read("src/ui.ts")).toContain("type BarItem, NavigationBar, Picker");
});

test("the white knob of a switch of iOS can be seen on the color behind it", () => {
	expect(behindKnob(theme.light)).toBe(theme.light.primary);
	expect(behindKnob(theme.dark)).toBe(theme.dark["muted-foreground"]);
	// The yellow of Trails is bright, but no white.
	expect(behindKnob({ ...theme.dark, primary: "#ffcb05" })).toBe("#ffcb05");
});

test("the system's button gives its handler an event, which says where it is", () => {
	const button = read("src/native/Button.svelte");
	expect(button).not.toContain("ontap?.()");
	expect(button).toContain("currentTarget: host");
	// Its type is a browser's `Event`, so a handler may call these.
	for (const name of ["preventDefault", "stopPropagation"]) expect(button).toContain(name);
	for (const name of ["SwiftHost", "ComposeHost"]) {
		expect(button).toContain(`<${name} bind:element={host}`);
		expect(read(`src/native/${name}.svelte`)).toContain("bind:this={element}");
	}
});

test("the system's button opens its link and sends its form, unless the handler says no", () => {
	const button = read("src/native/Button.svelte");
	const tap = button.slice(button.indexOf("function tap()"), button.indexOf("const c ="));
	const order = ["ontap?.(event)", "defaultPrevented) return", "goto(href", "submit(form)"];
	const places = order.map((words) => tap.indexOf(words));
	expect(places.every((place) => place >= 0)).toBe(true);
	expect(places).toEqual([...places].sort((a, b) => a - b));
	// One with a name is a part of what the form sends, which only a button of the page is.
	expect(button).toContain("if (type === 'submit' && rest.name) return undefined;");
});

test("a button of iOS without a box is as high as the others, and all of it takes a tap", () => {
	const button = read("src/native/Button.svelte");
	expect(button).toContain("ghost: 'plain'");
	expect(button).toContain("minHeight: heights[size]");
	expect(button).toContain("contentShape(swift.shapes.rectangle())");
	expect(button).toContain("isPlain ? swift.padding({ horizontal: 12 })");
});

test("a filled button of iOS has the theme's color, and its words the one that goes on it", () => {
	const button = read("src/native/Button.svelte");
	const color = (name: string) => (name.includes("-") ? `c['${name}']` : `c.${name}`);
	for (const [variant, name] of [
		["default", "primary"],
		["secondary", "secondary"],
		["destructive", "destructive"],
	] as const) {
		expect(css).toContain(`.sveltynx-button-${variant} {\n\tbackground-color: var(--${name});`);
		expect(button).toContain(`${variant}: 'borderedProminent'`);
		expect(button).toMatch(
			new RegExp(
				`tint: ${RegExp.escape(color(name))},\\s+ink: ${RegExp.escape(color(`${name}-foreground`))}`,
			),
		);
	}
});

test("a square button of iOS shows its symbol and not its words", () => {
	const button = read("src/native/Button.svelte");
	expect(button).toContain("{#if children && systemImage && size !== 'icon'}");
	expect(button).toContain("{:else if children && !systemImage}");
});

test("the tabs have the lines of their icons as one path, each from the corner", () => {
	const [plain, lines] = barItems([
		{ href: "/", label: "Home", systemImage: "house" },
		{ href: "/a", label: "A", iconPath: ["M1 2h3", "m5 6v7"] },
	]);
	expect(plain).toEqual({ href: "/", label: "Home", systemImage: "house", iconPath: undefined });
	expect(lines?.iconPath).toBe("M0 0M1 2h3M0 0m5 6v7");
});

test("the tabs of an iPad have the events and options that Swift knows", () => {
	const swift = read("../ios/Sources/Sveltynx/TabScreens.swift");
	const host = read("src/native/TabHost.svelte");
	expect(host).toContain("<native-tabs");
	for (const [, name] of host.matchAll(/^\t\ton(\w+)=\{\(event\)/gm))
		expect(swift).toContain(`LynxDetailEvent(name: "${name}"`);
	expect(read("../ios/Sources/Sveltynx/Elements.swift")).toContain('"native-tabs"');
});
