// The parts of the playground's frame that need no browser: files in one text, and what a phone does.
import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { phoneNotes } from "../../examples/docs/src/lib/phone-notes.js";

const examples = path.resolve(import.meta.dir, "../../examples/docs/src");
const messages = (code: string) => phoneNotes(code).problems.map(({ message }) => message);

describe("what the playground says about a phone", () => {
	test("finds nothing wrong with the docs' own examples", () => {
		for (const folder of ["demos", "playground"]) {
			for (const file of fs.readdirSync(path.join(examples, folder), { recursive: true })) {
				if (!String(file).endsWith(".svelte")) continue;
				const code = fs.readFileSync(path.join(examples, folder, String(file)), "utf8");
				expect({ file, problems: messages(code) }).toEqual({ file, problems: [] });
			}
		}
	});
	test("finds what a browser hides, with the line", () => {
		const code = `<script>\n\tdocument.title = "x";\n</script>\n<View onclick={go}>\n\tLoose\n\t<p>Hi</p>\n</View>`;
		expect(phoneNotes(code).problems).toEqual([
			{ message: "onclick does nothing on a phone. Write ontap.", line: 4 },
			{ message: "A phone does not draw text outside of <Text>.", line: 5 },
			{ message: "A phone does not draw <p>. Write <Text>.", line: 6 },
			{ message: "A phone has no document.", line: 2 },
		]);
		expect(messages("<view transition:fade><text>a</text></view>")[0]).toMatch(/stops the phone's/);
		expect(messages("<text>{@html a}</text>")[0]).toMatch(/stops the phone's/);
	});
	test("knows the app's window from the browser's, and that md: works", () => {
		expect(messages("<script>const wide = device.window.width > 700</script>")).toEqual([]);
		expect(messages("<script>const wide = window.innerWidth > 700</script>")).toHaveLength(1);
		expect(messages(`<View class="flex md:flex-row" />`)).toEqual([]);
	});
	test("knows text in blocks, and text that a component gets", () => {
		expect(messages("<Button>Save {count}</Button>")).toEqual([]);
		expect(messages("<text>{#if a}Yes{:else}No{/if}</text>")).toEqual([]);
		expect(messages("<view>{#each a as b}{b}{/each}</view>")).toHaveLength(1);
		expect(messages("Hello")).toHaveLength(1);
	});
});
