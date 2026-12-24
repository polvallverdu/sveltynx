// The docs as markdown, for AI agents: every page has it, and the links and the index lead somewhere.
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { convert } from "../src/markdown/convert.js";
import { full, index, packageFiles, readDocs, SITE } from "../src/markdown/docs.js";

const website = path.resolve(import.meta.dir, "..");
const root = path.resolve(website, "..");
const docs = readDocs(website);
const slugs = new Set(docs.map(({ slug }) => slug));
const LINK = /\]\(([^)\s]+)\)/g;

/** The text without its code, where a tag or an import is only an example. */
const prose = (markdown: string) =>
	markdown.replace(/^[> ]*(`{3,})[\s\S]*?^[> ]*\1$/gm, "").replace(/`[^`\n]*`/g, "");

/** The names a link after `#` can have in a page: its headings, as GitHub and the website write them. */
const anchors = (markdown: string) =>
	[...markdown.replace(/^[> ]*(`{3,})[\s\S]*?^[> ]*\1$/gm, "").matchAll(/^#+ (.*)$/gm)].map(
		([, heading = ""]) =>
			`#${heading
				.toLowerCase()
				.replace(/[^\p{L}\d\s_-]/gu, "")
				.replace(/\s/g, "-")}`,
	);

const page = (body: string) =>
	convert(`---\ntitle: A page\ndescription: About it.\n---\n\n${body}`, {
		demo: (name) => `<text>${name}</text>\n`,
		link: (href) => `LINK:${href}`,
	}).markdown.replace("# A page\n\nAbout it.\n\n", "");

describe("a page", () => {
	test("keeps its text, and loses the imports", () => {
		expect(page("import A from './A.astro';\nimport B from './B.astro';\n\nSome *text*.")).toBe(
			"Some *text*.\n",
		);
	});
	test("has the code of an example", () => {
		expect(page('<Demo name="card" title="src/routes/a/+page.svelte" screen />')).toBe(
			'```svelte title="src/routes/a/+page.svelte"\n<text>card</text>\n```\n',
		);
	});
	test("has asides as quotes, with the code in them", () => {
		expect(page('<Aside type="caution" title="Look out">\nOne\n\n```sh\nls\n```\n</Aside>')).toBe(
			"> **Caution: Look out**\n>\n> One\n>\n> ```sh\n> ls\n> ```\n",
		);
	});
	test("has each tab under its name", () => {
		expect(
			page(
				'<Tabs>\n<TabItem label="A">\n\none\n\n</TabItem>\n<TabItem label="B">\n\ntwo\n\n</TabItem>\n</Tabs>',
			),
		).toBe("**A**\n\none\n\n**B**\n\ntwo\n");
	});
	test("has cards as lists, and links where they belong", () => {
		expect(
			page(
				'<CardGrid>\n<LinkCard title="List" description="A long list." href="/components/list/" />\n</CardGrid>\n\nSee [List](/components/list/#props).',
			),
		).toBe(
			"- [List](LINK:/components/list/): A long list.\n\nSee [List](LINK:/components/list/#props).\n",
		);
	});
	test("has a tree of files as text", () => {
		expect(page("<FileTree>\n- src\n  - app.css The colors\n</FileTree>")).toBe(
			"```text\nsrc\n  app.css  # The colors\n```\n",
		);
	});
	test("says only which file a block of code is", () => {
		expect(page('```ts title="a.ts" ins={2} stage="1"\nlet a;\n```')).toBe(
			'```ts title="a.ts"\nlet a;\n```\n',
		);
	});
	test("fails for an element nobody wrote markdown for", () => {
		expect(() => page("<Chart />")).toThrow("<Chart> has no markdown");
	});
});

describe("the docs", () => {
	test("have a title, a description and nothing of MDX", () => {
		expect(docs.length).toBeGreaterThan(70);
		for (const { slug, title, description, markdown } of docs) {
			expect(title, slug).toBeTruthy();
			expect(description, slug).toBeTruthy();
			expect(prose(markdown), slug).not.toMatch(/<\/?[A-Z]|^import |^export |\{\/\*/m);
			expect(markdown.match(/^[> ]*`{3,}/gm)?.length ?? 0, `${slug}: open code`).toSatisfy(
				(count) => count % 2 === 0,
			);
		}
	});
	test("have links that lead to markdown that exists", () => {
		for (const { slug, markdown } of docs) {
			for (const [, href = ""] of prose(markdown).matchAll(LINK)) {
				expect(href, slug).toMatch(/^https?:|^mailto:|^#/);
				if (!href.startsWith(SITE) && !href.startsWith("#")) continue;
				const { pathname, hash } = new URL(href, `${SITE}/${slug}.md`);
				if (/^\/llms(-full)?\.txt$/.test(pathname)) continue;
				expect(pathname, slug).toEndWith(".md");
				const target = docs.find((doc) => `/${doc.slug}.md` === pathname);
				expect(target, `${slug} leads to ${href}`).toBeDefined();
				if (hash)
					expect(anchors(target?.markdown ?? ""), `${slug} leads to ${href}`).toContain(hash);
			}
		}
	});
	test("are all in the index, each once", () => {
		const text = index(docs, (slug) => `${SITE}/${slug}.md`, "");
		const listed = [...text.matchAll(LINK)].map(([, href = ""]) =>
			href.slice(SITE.length + 1).replace(/\.md$/, ""),
		);
		expect(listed.sort()).toEqual([...slugs].filter((slug) => slug !== "index").sort());
		const everything = full(docs);
		for (const { slug, markdown } of docs) {
			if (slug !== "index") expect(everything).toContain(markdown);
		}
	});
});

describe("the docs in @sveltynx/cli", () => {
	const files = packageFiles(website, "1.2.3");
	test("have links from file to file", () => {
		expect(files.get("README.md")).toContain("Sveltynx 1.2.3");
		expect(files.size).toBe(docs.length);
		for (const [file, text] of files) {
			for (const [, href = ""] of prose(text).matchAll(LINK)) {
				if (/^https?:|^mailto:|^#/.test(href)) continue;
				const target = path.posix.join(path.posix.dirname(file), href.replace(/#.*/, ""));
				expect([...files.keys()], `${file} leads to ${href}`).toContain(target);
			}
		}
	});
	test("are what its build wrote", () => {
		const folder = path.join(root, "packages/cli/docs");
		const { version } = JSON.parse(
			fs.readFileSync(path.join(root, "packages/cli/package.json"), "utf8"),
		);
		for (const [file, text] of packageFiles(website, version)) {
			expect(fs.readFileSync(path.join(folder, file), "utf8") === text, file).toBeTrue();
		}
	});
});

describe("what an agent is told", () => {
	const skill = fs.readFileSync(path.join(root, "skills/sveltynx/SKILL.md"), "utf8");
	const agents = fs.readFileSync(
		path.join(root, "packages/create/dist/template/AGENTS.md"),
		"utf8",
	);
	test("is the same in the skill and in a new app", () => {
		const rules = skill.slice(skill.indexOf("\n## "));
		expect(rules.length).toBeGreaterThan(2000);
		expect(agents).toEndWith(rules);
		expect(agents).not.toContain("__RULES__");
	});
	test("has the frontmatter that the format asks for", () => {
		const [, yaml = ""] = skill.match(/^---\n([\s\S]*?)\n---\n/) ?? [];
		expect(yaml).toMatch(/^name: sveltynx$/m);
		expect(yaml.match(/^description: (.*)$/m)?.[1]?.length).toBeLessThanOrEqual(1024);
	});
	test("names imports and components that exist", () => {
		const kit = fs.readFileSync(path.join(root, "packages/kit/src/web/components.js"), "utf8");
		for (const name of [
			"List",
			"Header",
			"Tabs",
			"Button",
			"Switch",
			"Checkbox",
			"Segments",
			"Select",
		]) {
			expect(kit).toContain(`as ${name} }`);
		}
		for (const name of ["device", "theme", "openUrl"]) {
			for (const file of ["web", "native"]) {
				expect(
					fs.readFileSync(path.join(root, `packages/core/src/device/${file}.ts`), "utf8"),
				).toMatch(new RegExp(`export (async )?(const|function|class) ${name}\\b`));
			}
		}
	});
	test("has a search that finds nothing in a new app and in the components", () => {
		const search = skill.match(/^grep .*$/m)?.[0].replace(" src ", " ") ?? "";
		const find = (...folders: string[]) =>
			spawnSync("sh", ["-c", `${search} ${folders.join(" ")}`], { cwd: root, encoding: "utf8" });
		expect(find("packages/create/dist", "packages/cli/components").stdout).toBe("");
		const wrong = fs.mkdtempSync(path.join(website, ".tmp-"));
		try {
			fs.writeFileSync(path.join(wrong, "a.svelte"), "<div>\n<view onclick={go}>\n<p>");
			expect(find(wrong).stdout.trim().split("\n")).toHaveLength(3);
		} finally {
			fs.rmSync(wrong, { recursive: true });
		}
	});
});

test("the page about commands has the help of the commands", () => {
	const commands = fs.readFileSync(
		path.join(website, "src/content/docs/reference/commands.mdx"),
		"utf8",
	);
	for (const file of ["packages/cli/bin.js", "packages/create/index.js"]) {
		const { stdout } = spawnSync("node", [path.join(root, file), "--help"], { encoding: "utf8" });
		expect(stdout.trim().length).toBeGreaterThan(50);
		expect(commands).toContain(stdout.trim());
	}
});

test("the page about the website as an app has the files of a new app", () => {
	const page = fs.readFileSync(path.join(website, "src/content/docs/guides/pwa.mdx"), "utf8");
	const text = page.replace(/^ {3}/gm, "");
	for (const file of ["src/service-worker/index.ts", "src/lib/new-version.ts"]) {
		const code = fs.readFileSync(path.join(root, "packages/create/pieces/pwa/all", file), "utf8");
		expect(text).toContain(code.trim());
	}
});
