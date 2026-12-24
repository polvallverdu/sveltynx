import { isHttpError } from "@sveltejs/kit";
import { createContext } from "svelte";
import { PLACES, type Place } from "./note.ts";
import { saveNote } from "./notes.remote.ts";
import { Outbox, Refused } from "./outbox.ts";

/** What the list shows. It stays while notes open and close next to it. */
export class View {
	place = $state<Place>("notes");
	label = $state<string>();
	text = $state("");

	/** `/?place=bin` and the others are for a browser without JavaScript. */
	constructor(asked: Pick<URLSearchParams, "get">) {
		const place = PLACES.find((it) => it === asked.get("place"));
		if (place) this.place = place;
		this.label = asked.get("label") || undefined;
		this.text = asked.get("q")?.slice(0, 200) ?? "";
	}

	show(place: Place, label?: string) {
		this.place = place;
		this.label = label;
		this.text = "";
	}
}

/** What the whole app shares while somebody is signed in. There is no outbox on the server. */
export const [getApp, setApp] = createContext<{
	view: View;
	readonly outbox: Outbox | undefined;
}>();

/** The errors that trying again does not help with. 401 and 429 pass by themselves. */
const FINAL = [400, 404, 413, 422];

export const openOutbox = (user: string) =>
	new Outbox({
		user,
		storage: localStorage,
		async send(change) {
			try {
				return await saveNote(change);
			} catch (error) {
				const { status, message } = reasonOf(error);
				if (FINAL.includes(status)) throw new Refused(message);
				throw error;
			}
		},
	});

/** What went wrong, in words. */
export function reasonOf(error: unknown): { status: number; message: string } {
	const { status = 0, body } = (error ?? {}) as { status?: number; body?: { message?: string } };
	if (isHttpError(error) || status) {
		return { status, message: body?.message ?? (error as Error).message ?? "It did not work" };
	}
	return { status: 0, message: "There is no connection" };
}
