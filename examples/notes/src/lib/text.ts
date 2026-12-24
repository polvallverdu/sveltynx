/**
 * A note is one text, as you would write it in a plain file. A line such as `- [x] Bread` is a thing
 * on a checklist, and `![](/pictures/...)` is a picture. So it can be searched, shared, compared and
 * edited without JavaScript as what it is. The editor shows it in blocks.
 */
export type Block =
	| { kind: "text"; text: string }
	| { kind: "check"; text: string; done: boolean }
	| { kind: "picture"; id: string; width: number; height: number };

const CHECK = /^- \[([ xX])\](?: (.*))?$/;
const PICTURE = /^!\[(\d+)x(\d+)\]\(\/pictures\/([0-9a-f-]{36})\)$/;

export function parse(body: string): Block[] {
	const blocks: Block[] = [];
	let lines: string[] | undefined;
	const endText = () => {
		if (lines) blocks.push({ kind: "text", text: lines.join("\n") });
		lines = undefined;
	};
	for (const line of body.split("\n")) {
		const check = CHECK.exec(line);
		const picture = PICTURE.exec(line);
		if (check) {
			endText();
			blocks.push({ kind: "check", done: check[1] !== " ", text: check[2] ?? "" });
		} else if (picture) {
			endText();
			const [, width, height, id = ""] = picture;
			blocks.push({ kind: "picture", id, width: Number(width), height: Number(height) });
		} else {
			lines ??= [];
			lines.push(line);
		}
	}
	endText();
	return blocks;
}

export const write = (blocks: readonly Block[]): string => blocks.map(line).join("\n");

function line(block: Block): string {
	if (block.kind === "text") return block.text;
	if (block.kind === "check") return `- [${block.done ? "x" : " "}] ${block.text}`;
	return `![${block.width}x${block.height}](/pictures/${block.id})`;
}

/** The ids of the pictures in a text, each once. */
export const picturesIn = (body: string): string[] => [
	...new Set(parse(body).flatMap((block) => (block.kind === "picture" ? [block.id] : []))),
];

/** What a list shows of a note. */
export interface Glance {
	title: string;
	preview: string;
	picture: string | null;
	done: number;
	checks: number;
}

const LONG = 160;

/** The beginning is enough for `preview`, but not for the checks. */
export function glance({ title, body }: { title: string; body: string }): Glance {
	const blocks = parse(body);
	const checks = blocks.filter((block) => block.kind === "check");
	const words: string[] = [];
	for (const block of blocks) {
		if (block.kind === "text") words.push(...block.text.split("\n"));
		// What is left to do says more than what is done.
		else if (block.kind === "check" && !block.done) words.push(block.text);
	}
	const lines = words.map((text) => text.trim()).filter(Boolean);
	const picture = blocks.find((block) => block.kind === "picture");
	// Without a title, the first line stands in for it.
	const heading = title.trim() || (lines.shift() ?? "");
	return {
		title: heading.slice(0, LONG),
		preview: lines.join(" · ").slice(0, LONG),
		picture: picture?.id ?? null,
		done: checks.filter(({ done }) => done).length,
		checks: checks.length,
	};
}

/** For another app: no brackets, and no addresses that only the owner can open. */
export function plain({ title, body }: { title: string; body: string }): string {
	const lines = parse(body).flatMap((block) => {
		if (block.kind === "text") return [block.text];
		if (block.kind === "check") return [`${block.done ? "☑" : "☐"} ${block.text}`];
		return [];
	});
	return [title.trim(), lines.join("\n").trim()].filter(Boolean).join("\n\n");
}
