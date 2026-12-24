import { afterAll, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { withoutIosShareExtension } from "../../cli/src/ios-sharing.js";
import { withoutIosWidgetExtension } from "../../cli/src/ios-widgets.js";
import { checkTheme } from "../../cli/src/theme.js";
import { makeApp, pick } from "../make.js";
import { MANAGERS, PIECES, TEMPLATES } from "../pieces.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "create-sveltynx-"));
afterAll(() => fs.rmSync(root, { recursive: true }));
const create = (...args: string[]) =>
	spawnSync("node", [path.resolve(import.meta.dir, "../index.js"), ...args], {
		cwd: root,
		encoding: "utf8",
		env: { ...process.env, npm_config_user_agent: "" },
	});
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");

test("makes a project with the app's own name and real versions", () => {
	const { status, stdout } = create("my-first_app", "--name", 'Ana "A"');
	expect(status).toBe(0);
	expect(stdout).toContain("cd my-first_app");
	expect(read("my-first_app/sveltynx.config.js")).toContain('name: "Ana \\"A\\""');
	expect(read("my-first_app/sveltynx.config.js")).toContain('id: "com.example.myfirstapp"');
	expect(read("my-first_app/README.md")).toStartWith('# Ana "A"\n');
	expect(read("my-first_app/package.json")).not.toMatch(/catalog:|workspace:/);
	expect(read("my-first_app/README.md")).toStartWith('# Ana "A"\n');
	expect(read("my-first_app/AGENTS.md")).toStartWith('# Ana "A"\n');
	expect(read("my-first_app/CLAUDE.md")).toBe("@AGENTS.md\n");
	expect(read("my-first_app/.gitignore")).toContain("node_modules");
	expect(read("my-first_app/android/.gitignore")).toContain(".gradle");
	expect(read("my-first_app/ios/.gitignore")).toContain("xcuserdata");
	expect(read("my-first_app/ios/App.xcodeproj/project.pbxproj")).toContain("PRODUCT_NAME");
	expect(create("my-first_app").status).toBe(1);
	expect(create("other", "--id", "no").stderr).toContain("is not an app id");
});

test("says what is wrong before it makes anything", () => {
	const wrong = (...args: string[]) => {
		const { status, stderr } = create(...args);
		expect(status).toBe(1);
		return stderr;
	};
	expect(wrong()).toContain("Name a folder");
	expect(wrong("x", "y")).toContain("Name one folder, not 2: x y");
	expect(wrong("x", "--maps")).toContain("Unknown option '--maps'");
	expect(wrong("x", "--template", "demo")).toContain("There are: tabs, minimal");
	expect(wrong("x", "--install", "deno")).toContain("Choose one: bun, npm, pnpm, yarn");
	expect(wrong("x", "--install", "npm", "--no-install")).toContain("not both");
	expect(wrong("x", "--tailwind", "--no-tailwind")).toContain("not both");
	expect(fs.existsSync(path.join(root, "x"))).toBe(false);
});

test("the help has every piece, template and package manager", () => {
	const { status, stdout } = create("--help");
	expect(status).toBe(0);
	for (const piece of Object.keys(PIECES)) expect(stdout).toContain(piece);
	for (const name of [...Object.keys(TEMPLATES), ...Object.keys(MANAGERS)])
		expect(stdout).toContain(name);
});

test("without options it is the starter with Tailwind, and a piece keeps Tailwind", () => {
	create("usual", "--yes");
	const usual = JSON.parse(read("usual/package.json"));
	expect(Object.keys(usual.devDependencies)).toContain("tailwindcss");
	expect(
		Object.keys(usual.devDependencies).filter((name) => name.startsWith("@sveltynx/")),
	).toEqual(["@sveltynx/cli", "@sveltynx/kit"]);
	expect(fs.readdirSync(path.join(root, "usual/src/routes")).sort()).toEqual([
		"+error.svelte",
		"+layout.svelte",
		"+page.server.ts",
		"+page.svelte",
		"about",
		"settings",
	]);
	create("with-map", "--map");
	expect(read("with-map/package.json")).toContain('"tailwindcss"');
	create("without", "--map", "--no-tailwind");
	expect(read("without/package.json")).not.toContain("tailwind");
});

test("asks in a terminal, and says how to do it again without questions", async () => {
	let said = "";
	let heard = () => {};
	const child = Bun.spawn(["node", path.resolve(import.meta.dir, "../index.js")], {
		cwd: root,
		env: { ...process.env, CI: "", npm_config_user_agent: "npm/11.0.0" },
		terminal: {
			cols: 100,
			rows: 50,
			data(_, bytes) {
				said += new TextDecoder().decode(bytes);
				heard();
			},
		},
	});
	const down = "\x1b[B";
	/** Waits for a question, then types the answer. */
	const answer = async (question: string, ...keys: string[]) => {
		while (!said.includes(question)) await new Promise<void>((resolve) => (heard = resolve));
		// The keys are read once the question is drawn.
		for (const key of keys) {
			await Bun.sleep(30);
			child.terminal?.write(key);
		}
	};
	await answer("Where should the app go?", "asked", "\r");
	await answer("What is it called?", "\r");
	await answer("What is its id", "\r");
	await answer("How do you want to start?", down, "\r");
	// Not Tailwind, but the map.
	await answer("What do you want to add?", " ", down, down, down, " ", "\r");
	await answer("Install the packages now?", down, down, down, down, "\r");
	expect(await child.exited).toBe(0);
	expect(said).toContain(
		"npm create sveltynx asked -- --template minimal --no-tailwind --map --yes",
	);
	expect(read("asked/src/app.css")).toContain(".screen {");
	expect(read("asked/README.md")).toContain("npm run dev");
	expect(fs.existsSync(path.join(root, "asked/src/routes/map/+page.svelte"))).toBe(true);
});

test("a comment with a question mark says who gets a line", () => {
	const text = "a\nb //? map\nc <!--? !map | pwa -->\n/*? css { */\nd\n/*? } */\n# why? #? npm\n";
	expect(pick(text, new Set(["map"]))).toBe("a\nb\n");
	expect(pick(text, new Set(["css", "npm"]))).toBe("a\nc\nd\n# why?\n");
	expect(pick(text, new Set(["map", "pwa"]))).toBe("a\nb\nc\n");
});

test("every combination is whole: nothing left over, and nothing missing", () => {
	const added = Object.keys(PIECES);
	const target = path.join(root, "all");
	for (let choice = 0; choice < 2 ** added.length; choice++) {
		const pieces = added.filter((_, index) => choice & (1 << index));
		for (const template of Object.keys(TEMPLATES)) {
			const manager = Object.keys(MANAGERS)[choice % 4] as string;
			makeApp(target, { name: "A {b} & c", id: "com.example.all", template, pieces, manager });
			const about = `${template} ${pieces} with ${manager}`;
			const files = (fs.readdirSync(target, { recursive: true }) as string[])
				.map((file) => file.replaceAll("\\", "/"))
				.filter((file) => fs.statSync(path.join(target, file)).isFile());
			const has = (file: string) => files.includes(file);
			const { devDependencies } = JSON.parse(read("all/package.json"));
			const routes = files
				.filter((file) => file.endsWith("+page.svelte"))
				.map((file) => file.slice("src/routes".length, -"/+page.svelte".length) || "/");
			for (const file of files) {
				if (/^(ios|android)\/|\.png$/.test(file)) continue;
				const text = read(`all/${file}`);
				const where = `${file} of ${about}`;
				if (/(\/\/|#|\/\*|<!--)\? |__[A-Z_]+__|\n\n\n|[ \t]\n/.test(text)) throw new Error(where);
				for (const [, name] of text.matchAll(/from ["']#lib\/([^"']+)["']/g))
					if (!has(`src/lib/${name}`)) throw new Error(`${where} imports ${name}`);
				for (const [, name] of text.matchAll(/from ["'](@sveltynx\/[\w-]+)/g))
					if (!devDependencies[name as string]) throw new Error(`${where} imports ${name}`);
				if (!file.endsWith(".svelte")) continue;
				for (const [, href] of text.matchAll(/(?:href=|href: |back=)["'](\/[^"']*)["']/g))
					if (!routes.includes(href as string)) throw new Error(`${where} links to ${href}`);
			}
			expect(checkTheme(target)).toEqual([]);
			// A page that is made once cannot have what the server makes each time.
			for (const file of files.filter((file) => file.endsWith("+page.ts")))
				expect(has(file.replace("+page.ts", "+page.server.ts"))).toBe(false);
			fs.rmSync(target, { recursive: true });
		}
	}
});

test.each([
	["notes", "android"],
	["notes", "ios"],
	["native", "android"],
	["native", "ios"],
])("the %s example has the template's %s project", (name, folder) => {
	const template = path.resolve(import.meta.dir, "../template", folder);
	const example = path.resolve(import.meta.dir, "../../../examples", name, folder);
	const files = fs
		.readdirSync(template, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => path.relative(template, path.join(entry.parentPath, entry.name)));
	expect(files.length).toBeGreaterThan(2);
	for (const file of files) {
		const copy = file === "gitignore" ? ".gitignore" : file;
		const actual = fs.readFileSync(path.join(example, copy));
		const expected = fs.readFileSync(path.join(template, file));
		if (name === "native" && folder === "ios" && file.endsWith("/project.pbxproj")) {
			const generated = withoutIosWidgetExtension(withoutIosShareExtension(actual.toString()));
			expect(generated).toBe(expected.toString());
		} else {
			expect(actual.equals(expected)).toBe(true);
		}
	}
});
