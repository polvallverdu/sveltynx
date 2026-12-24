/** Every page of the docs as markdown, and the index of them, for the website and for `@sveltynx/cli`. */
import fs from "node:fs";
import path from "node:path";
import { sidebar } from "../sidebar.js";
import { convert, type Page, SITE } from "./convert.js";

export { SITE };

export interface Doc extends Page {
	/** `guides/styling`. The home page is `index`. */
	slug: string;
}

/** `/guides/styling/#fonts` to `guides/styling` and `#fonts`. */
export function readLink(href: string): { slug: string; hash: string } {
	const [address = "", hash] = href.split("#");
	const slug = address.replace(/^\/|(\/|\.md)$/g, "") || "index";
	return { slug, hash: hash ? `#${hash}` : "" };
}

/** The markdown of a page as the website serves it: the page's own address, and `.md`. */
export const siteLink = (href: string) => {
	if (href.endsWith(".txt")) return SITE + href;
	const { slug, hash } = readLink(href);
	return `${SITE}/${slug}.md${hash}`;
};

/** Reads `website/src/content/docs`. `link` is told the page that has the link. */
export function readDocs(
	website: string,
	link: (href: string, from: string) => string = siteLink,
): Doc[] {
	const content = path.join(website, "src/content/docs");
	const demos = path.join(website, "../examples/docs/src/demos");
	return fs
		.readdirSync(content, { recursive: true, encoding: "utf8" })
		.filter((file) => /\.mdx?$/.test(file))
		.map((file) => {
			const slug = file
				.split(path.sep)
				.join("/")
				.replace(/\.mdx?$/, "");
			const page = convert(fs.readFileSync(path.join(content, file), "utf8"), {
				demo: (name) => fs.readFileSync(path.join(demos, `${name}.svelte`), "utf8"),
				link: (href) => link(href, slug),
			});
			return { slug, ...page };
		})
		.sort((a, b) => a.slug.localeCompare(b.slug));
}

type Item = string | { label: string; slug?: string; link?: string; items?: Item[] };

const slugsOf = (item: Item): string[] => {
	if (typeof item === "string") return [item];
	if (item.items) return item.items.flatMap(slugsOf);
	return [item.slug ?? readLink(item.link ?? "/").slug];
};

/** The groups of the sidebar, with their pages. It throws if a page is in none of them. */
export function groups(docs: Doc[]): { label: string; docs: Doc[] }[] {
	const left = new Map(docs.map((doc) => [doc.slug, doc]));
	left.delete("index");
	const found = (sidebar as { label: string; items: Item[] }[]).map((group) => ({
		label: group.label,
		docs: group.items.flatMap(slugsOf).map((slug) => {
			const doc = left.get(slug);
			if (!doc) throw new Error(`The sidebar has "${slug}" twice, or there is no such page`);
			left.delete(slug);
			return doc;
		}),
	}));
	if (left.size) {
		throw new Error(`Not in website/src/sidebar.js: ${[...left.keys()].join(", ")}`);
	}
	return found;
}

const ABOUT = `Sveltynx makes native Android and iOS apps and a website from one SvelteKit app. On the phone it draws native views with Lynx: there is no browser, no HTML elements but \`<a>\`, \`<button>\`, \`<form>\`, \`<input>\` and \`<textarea>\`, and no \`document\`. Write \`<View>\` and \`<Text>\` from \`@sveltynx/kit/components\`, and \`ontap\`.`;

/** The index: each page with its description. */
export function index(docs: Doc[], link: (slug: string) => string, note: string): string {
	const list = groups(docs).map(
		(group) =>
			`## ${group.label}\n\n${group.docs
				.map((doc) => `- [${doc.title}](${link(doc.slug)}): ${doc.description}`)
				.join("\n")}`,
	);
	return `# Sveltynx\n\n> ${ABOUT}\n\n${note}\n\n${list.join("\n\n")}\n`;
}

/** All pages in one file, in the order of the index. */
export function full(docs: Doc[]): string {
	const pages = groups(docs)
		.flatMap((group) => group.docs)
		.map((doc) => `<!-- ${SITE}/${doc.slug}/ -->\n\n${doc.markdown}`);
	return `# Sveltynx\n\n> ${ABOUT}\n\nEvery page of the docs. The index is ${SITE}/llms.txt\n\n---\n\n${pages.join("\n---\n\n")}`;
}

/**
 * The files that `@sveltynx/cli` ships, for an agent that works in an app: `README.md` is the index,
 * and the links lead from file to file.
 */
export function packageFiles(website: string, version: string): Map<string, string> {
	const file = (slug: string) => (slug === "index" ? "README.md" : `${slug}.md`);
	const docs = readDocs(website, (href, from) => {
		if (href.endsWith(".txt")) return SITE + href;
		const { slug, hash } = readLink(href);
		return path.posix.relative(path.posix.dirname(file(from)), file(slug)) + hash;
	});
	const note = `The docs of Sveltynx ${version}, the version that is installed here. The same pages are at ${SITE}, for the newest version.`;
	const files = new Map([[file("index"), index(docs, file, note)]]);
	for (const doc of docs) if (doc.slug !== "index") files.set(file(doc.slug), doc.markdown);
	return files;
}
