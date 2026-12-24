/**
 * The playground's links. The code is in the part after `#`, which a browser does not send to a
 * server: `#code=` and the code, packed, or `#demo=` and the name of an example of the docs. After
 * them there can be `&view=`, which `size.ts` reads.
 */

/** The most code a link can hold, in bytes. A small link can unpack to far more. */
export const LIMIT = 200_000;

export const isTooLong = (code: string) => new Blob([code]).size > LIMIT;

export class LinkError extends Error {}

async function pack(code: string): Promise<string> {
	const packed = new Blob([code]).stream().pipeThrough(new CompressionStream("deflate-raw"));
	const bytes = new Uint8Array(await new Response(packed).arrayBuffer());
	let text = "";
	for (const byte of bytes) text += String.fromCharCode(byte);
	return btoa(text).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

async function unpack(text: string): Promise<string> {
	const parts: BlobPart[] = [];
	let size = 0;
	try {
		const packed = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
		const bytes = Uint8Array.from(packed, (char) => char.charCodeAt(0));
		const reader = new Blob([bytes])
			.stream()
			.pipeThrough(new DecompressionStream("deflate-raw"))
			.getReader();
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			size += value.length;
			if (size > LIMIT) {
				void reader.cancel().catch(() => {});
				break;
			}
			parts.push(value as BlobPart);
		}
	} catch {
		throw new LinkError("The code in this link cannot be read. The link may be cut off.");
	}
	if (size > LIMIT) throw new LinkError("The code in this link is too long.");
	return new Blob(parts).text();
}

/** The part after `#` for `code`. */
export const hashOf = async (code: string) => `#code=${await pack(code)}`;

/** The playground with `code`. */
export const linkTo = async (code: string) => `/playground/${await hashOf(code)}`;

/** What the part after `#` asks for. */
export async function readHash(hash: string): Promise<{ code?: string; demo?: string }> {
	const [, kind, value = ""] = /^#(code|demo)=([^&]*)/.exec(hash) ?? [];
	if (kind === "code") return { code: await unpack(value) };
	if (kind === "demo") return { demo: value };
	return {};
}
