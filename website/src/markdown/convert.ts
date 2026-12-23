/**
 * Turns a page of the docs (`.mdx`) into plain markdown, for AI agents and for whoever reads it
 * without a browser. The text stays as it is written: only what is not markdown is replaced. It is
 * read with satteri, the parser the website itself uses.
 */
import { mdxToMdast } from "satteri";
import { fileOf, TRAILS } from "../trails.js";

export const SITE = "https://sveltynx.polv.dev";

export interface Options {
	/** The code of an example in `examples/docs/src/demos`. */
	demo: (name: string) => string;
	/** Where a link of the site, such as `/guides/styling/#fonts`, goes. */
	link: (href: string) => string;
}

interface Node {
	type: string;
	name?: string | null;
	value?: string;
	url?: string;
	lang?: string | null;
	meta?: string | null;
	attributes?: { type: string; name?: string; value?: unknown }[];
	children?: Node[];
	position?: { start: { offset: number; line: number; column: number }; end: { offset: number } };
}

export interface Page {
	title: string;
	description: string;
	/** The page, from its title on. */
	markdown: string;
}

/** `title: "A"` of the frontmatter. Only the first level, where titles and descriptions are. */
function field(yaml: string, name: string): string {
	const value = yaml.match(new RegExp(`^${name}: *(.*)$`, "m"))?.[1]?.trim() ?? "";
	return value.startsWith('"') ? (JSON.parse(value) as string) : value;
}

/** Without the indent it has as a child of another element. */
function dedent(text: string): string {
	const lines = text.replace(/^\n+|\s+$/g, "").split("\n");
	const indents = lines.filter((line) => line.trim()).map((line) => /^\s*/.exec(line)?.[0].length);
	const least = Math.min(...(indents as number[]));
	return lines.map((line) => line.slice(least)).join("\n");
}

const fence = (code: string, info: string) => {
	const ticks = "`".repeat(
		Math.max(3, ...[...code.matchAll(/`{3,}/g)].map(([all]) => all.length + 1)),
	);
	return `${ticks}${info}\n${code.trimEnd()}\n${ticks}`;
};

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function convert(source: string, { demo, link }: Options): Page {
	const root = mdxToMdast(source, { features: { frontmatter: true } }) as unknown as Node;
	const yaml = root.children?.find(({ type }) => type === "yaml")?.value ?? "";
	const title = field(yaml, "title");
	const description = field(yaml, "description");

	/** The source of a part, with every element in it replaced. */
	function render(nodes: Node[], start: number, end: number): string {
		let result = "";
		let at = start;
		for (const node of nodes) {
			const from = node.position?.start.offset;
			const to = node.position?.end.offset;
			if (from === undefined || to === undefined) continue;
			result += source.slice(at, from) + one(node, from, to);
			at = to;
			// Imports leave nothing, not even their empty line.
			if (node.type === "mdxjsEsm") while (source[at] === "\n") at++;
		}
		return result + source.slice(at, end);
	}

	const inside = (node: Node): string => {
		const children = node.children ?? [];
		const from = children[0]?.position?.start;
		const to = children.at(-1)?.position?.end.offset;
		if (!from || to === undefined) return "";
		// With the spaces before the first child, so the lines after it keep their indent.
		const first = from.offset - (from.column - 1);
		const lead = source.slice(first, from.offset);
		return dedent(render(children, lead.trim() ? from.offset : first, to));
	};

	function one(node: Node, from: number, to: number): string {
		switch (node.type) {
			case "yaml":
			case "mdxjsEsm":
				return "";
			case "code": {
				// The title says which file it is. The rest of the line is about how the website draws it.
				const [first = "", ...rest] = source.slice(from, to).split("\n");
				const ticks = /^[`~]+/.exec(first)?.[0] ?? "```";
				const name = /\btitle=("[^"]*")/.exec(node.meta ?? "")?.[1];
				return [`${ticks}${node.lang ?? ""}${name ? ` title=${name}` : ""}`, ...rest].join("\n");
			}
			case "link":
			case "definition": {
				const text = render(node.children ?? [], from, to);
				const { url } = node;
				if (!url?.startsWith("/")) return text;
				const at = text.lastIndexOf(url);
				return text.slice(0, at) + link(url) + text.slice(at + url.length);
			}
			case "mdxJsxFlowElement":
			case "mdxJsxTextElement":
				return element(node);
			case "mdxFlowExpression":
			case "mdxTextExpression":
				throw new Error(`{${node.value}} has no markdown (${title})`);
			default:
				return node.children ? render(node.children, from, to) : source.slice(from, to);
		}
	}

	function element(node: Node): string {
		const read = (name: string) => {
			const value = node.attributes?.find((attribute) => attribute.name === name)?.value;
			return typeof value === "string" ? value : undefined;
		};
		const need = (name: string) => {
			const value = read(name);
			if (value === undefined) throw new Error(`<${node.name}> has no ${name} (${title})`);
			return value;
		};
		switch (node.name) {
			case "Demo": {
				const file = read("title") ?? "src/routes/+page.svelte";
				return fence(demo(need("name")), `svelte title=${JSON.stringify(file)}`);
			}
			case "Aside": {
				const type = capital(read("type") ?? "note");
				const name = read("title");
				const text = `**${name ? `${type}: ${name}` : type}**\n\n${inside(node)}`;
				return text.replace(/^(?=.)/gm, "> ").replace(/^$/gm, ">");
			}
			case "Tabs":
				return (node.children ?? []).map(element).join("\n\n");
			case "Steps":
			case "CardGrid":
				return inside(node);
			case "TabItem":
				return `**${need("label")}**\n\n${inside(node)}`;
			case "Card":
				return `- **${need("title")}**: ${inside(node).replace(/\n+/g, " ")}`;
			case "LinkCard":
				return `- [${need("title")}](${link(need("href"))}): ${need("description")}`;
			case "FileTree":
				// "- app.css The colors": the file, and what it is.
				return fence(
					inside(node)
						.replace(/^(\s*)- (\S+)(?: (?=.))?/gm, "$1$2  # ")
						.replace(/ +# $/gm, ""),
					"text",
				);
			case "Recording":
				return `(On the website: a recording of the real app. ${need("caption")}.)`;
			case "Trails": {
				const file = read("file");
				if (file) return TRAILS ? `[\`${file}\`](${fileOf(file)})` : `\`${file}\``;
				return TRAILS ? `Its code is at ${TRAILS}.` : "Its code is not public yet.";
			}
			case "div":
				return inside(node);
			case "Image":
				return `(On the website: a picture. ${need("alt")})`;
			case "ThemeEditor":
				return `(On the website: the editor, at ${SITE}/theme/. By hand, change \`src/theme.json\` as in [Theming](${link("/guides/theming/")}).)`;
			case "Playground":
				return `(On the website: an editor and the running result, at ${SITE}/playground/. In an app, \`bun run dev\` shows the same website build.)`;
			default:
				throw new Error(
					`<${node.name}> has no markdown (${title}). Say what it becomes in website/src/markdown/convert.ts`,
				);
		}
	}

	const body = render(root.children ?? [], 0, source.length).trim();
	return { title, description, markdown: `# ${title}\n\n${description}\n\n${body}\n` };
}
