import type { listNotes } from "./server/store.ts";

type Note = ReturnType<typeof listNotes>["notes"][number];

/** The notes `/api/notes` answered with. JSON has no dates, so they are text in it. */
export async function readNotes(response: Response): Promise<Note[]> {
	const { notes } = (await response.json()) as {
		notes: (Omit<Note, "changed"> & { changed: string })[];
	};
	return notes.map((note) => ({ ...note, changed: new Date(note.changed) }));
}
