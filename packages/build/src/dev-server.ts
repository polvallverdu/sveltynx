import fs from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { originalPositionFor, TraceMap } from "@jridgewell/trace-mapping";

type Event = { type: "built" } | { type: "error"; message: string };

/**
 * What the app on the phone talks to while developing. It hears about each build, so it can load
 * the new one, and asks where in the source an error was. `DevServer.kt` is the other half.
 */
export class DevServer {
	readonly #phones = new Set<ServerResponse>();
	#last: Event | undefined;

	constructor(
		private readonly root: string,
		private readonly output: () => string,
	) {}

	send(event: Event): void {
		this.#last = event;
		for (const phone of this.#phones) phone.write(`data: ${JSON.stringify(event)}\n\n`);
	}

	middleware = async (
		request: IncomingMessage,
		response: ServerResponse,
		next: () => void,
	): Promise<void> => {
		if (request.url === "/__sveltynx/events") {
			response.writeHead(200, {
				"content-type": "text/event-stream",
				"cache-control": "no-cache, no-transform",
				connection: "keep-alive",
			});
			response.write(this.#last ? `data: ${JSON.stringify(this.#last)}\n\n` : ":\n\n");
			this.#phones.add(response);
			request.on("close", () => this.#phones.delete(response));
			return;
		}
		if (request.url === "/__sveltynx/stack" && request.method === "POST") {
			let stack = "";
			for await (const chunk of request) stack += chunk;
			const text = this.#locate(stack);
			console.error(`\n[phone] ${text}\n`);
			response.end(text);
			return;
		}
		next();
	};

	/** Puts source positions in a stack, and leaves out the lines of Svelte and Sveltynx. */
	#locate(stack: string): string {
		let map: TraceMap;
		try {
			map = new TraceMap(
				fs.readFileSync(path.join(this.output(), ".rspeedy/main/main-thread.js.map"), "utf8"),
			);
		} catch {
			return stack;
		}
		return stack
			.split("\n")
			.flatMap((line) => {
				const [, before, row, column] = /^(\s*at .*?)\(?[^\s(]*?:(\d+):(\d+)\)?$/.exec(line) ?? [];
				if (!row || !column) return line;
				const found = originalPositionFor(map, {
					line: Number(row),
					column: Math.max(0, Number(column) - 1),
				});
				if (!found.source) return line;
				const file = found.source.replace(/^(?:webpack|file|rspack):\/\/\/?(?:[^/]*\/)?/, "");
				if (/node_modules|^webpack\/|packages\/core\/dist/.test(file)) return [];
				return `${before}(${path.relative(this.root, path.resolve(this.root, file))}:${found.line}:${(found.column ?? 0) + 1})`;
			})
			.join("\n");
	}
}
