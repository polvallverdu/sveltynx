import { afterEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { type Component, flushSync, mount } from "svelte";
import { compile, compileModule } from "svelte/compiler";
import { type FakeElement, print } from "./engine.js";

const core = path.resolve(import.meta.dir, "..");
const native = path.resolve(import.meta.dir, "../../kit/src/native");
const { setPage, default: renderer } = await import(`${core}/src/renderer.ts`);

type Draw = (list: FakeElement, id: number, index: number, operation: number) => number;
interface FakeList extends FakeElement {
	draw: Draw;
}
let lists: FakeList[] = [];
Object.assign(globalThis, {
	__CreateList(_: number, draw: Draw) {
		const list = __CreateElement("list", 0) as unknown as FakeList;
		list.draw = draw;
		lists.push(list);
		return list;
	},
});
/** The engine asks for the rows that `update-list-info` tells it of. */
function drawRows() {
	for (const list of lists) {
		const info = list.attributes["update-list-info"] as { insertAction: { position: number }[] };
		for (const { position } of info.insertAction) list.draw(list, list.id, position, 0);
	}
}

let folder = "";
afterEach(async () => {
	lists = [];
	await rm(folder, { recursive: true });
});

async function render(source: string) {
	folder = await mkdtemp(path.join(import.meta.dir, ".tmp-"));
	const write = async (name: string, code: string) =>
		Bun.write(path.join(folder, name), code.replaceAll("./changes.js", `${native}/changes.ts`));
	const component = async (name: string, code: string) => {
		const experimental = { customRenderer: `${core}/src/renderer.ts` };
		const { js } = compile(code, { filename: `${name}.svelte`, experimental });
		await write(`${name}.js`, js.code.replaceAll("List.svelte", "List.js"));
	};
	const row = await Bun.file(`${native}/row.svelte.js`).text();
	await write("row.svelte.js", compileModule(row, { filename: "row.svelte.js" }).js.code);
	await component("List", await Bun.file(`${native}/List.svelte`).text());
	await component("Test", `<script>import List from './List.svelte';${source}`);
	const { default: Test } = (await import(`${folder}/Test.js`)) as { default: Component };
	const page = __CreatePage("0", 0) as unknown as FakeElement;
	mount(Test, { target: setPage(page as never), renderer });
	// As at the app's start: the engine asks before Svelte ran the effects.
	drawRows();
	flushSync();
	return page;
}

const row = "<List {items}>{#snippet row(item)}<text>{item.name}</text>{/snippet}</List>";
const shown = (names: string[]) =>
	`<page><list>${names.map((name) => `<list-item><text>${name}</text></list-item>`).join("")}</list></page>`;

test("draws the rows of a plain array", async () => {
	const page = await render(
		`const items = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]</script>${row}`,
	);
	expect(print(page)).toBe(shown(["A", "B"]));
});

test("draws the rows of an array in $state", async () => {
	const page = await render(
		`const items = $state([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }])</script>${row}`,
	);
	expect(print(page)).toBe(shown(["A", "B"]));
});
