import { glance } from "../text.ts";
import type { Database } from "./db.ts";
import { label, note, noteLabel } from "./schema.ts";

/** What a guest finds. Each one shows something that the app can do, and can be deleted. */
const LABELS = [
	{ name: "Home", color: 0 },
	{ name: "Trips", color: 3 },
];

const NOTES = [
	{
		title: "A good place to start",
		label: undefined,
		pinned: true,
		body: `Write anything here. It saves by itself, also without a connection.

- [x] Open the app
- [ ] Tick this line
- [ ] Press enter at the end of it for a new one
- [ ] Add a photo with the button below

Everything you write belongs to you alone. Make an account in the settings and it comes along to your other devices.`,
	},
	{
		title: "Saturday market",
		label: "Home",
		pinned: false,
		body: `- [ ] Tomatoes, the ugly ones
- [ ] Goat cheese from the second stall
- [x] Bread
- [ ] Something for the neighbors' cat

The stall with the olives closes at one.`,
	},
	{
		title: "Night train to Lisbon",
		label: "Trips",
		pinned: false,
		body: `Leaves at 21:43 from platform 6. Seats are better on the left, for the river.

- [x] Tickets
- [ ] Ear plugs
- [ ] Ask Marta about the place with the tiles`,
	},
	{
		title: "",
		label: undefined,
		pinned: false,
		body: "Words that sound like what they are: murmur, crisp, puddle, hush.",
	},
];

/** In one go, as a guest waits for it, and each question to the database takes time. */
export async function addStarters(db: Database, userId: string): Promise<void> {
	const labels = LABELS.map((it) => ({ ...it, id: crypto.randomUUID(), userId }));
	const now = Date.now();
	const notes = NOTES.map(({ title, body, pinned }, index) => ({
		id: crypto.randomUUID(),
		userId,
		title,
		body,
		glance: glance({ title, body }),
		pinned,
		edit: crypto.randomUUID(),
		changed: now - index * 60_000,
	}));
	const marks = NOTES.flatMap(({ label: name }, index) => {
		const labelId = labels.find((it) => it.name === name)?.id;
		const noteId = notes[index]?.id;
		return labelId && noteId ? [{ noteId, labelId }] : [];
	});
	await db.batch([
		db.insert(label).values(labels),
		db.insert(note).values(notes),
		db.insert(noteLabel).values(marks),
	]);
}
