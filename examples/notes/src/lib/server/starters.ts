import type { Database } from "./db.ts";
import { type Owner, save } from "./save.ts";
import { label } from "./schema.ts";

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

export async function addStarters(db: Database, owner: Owner): Promise<void> {
	const labels = LABELS.map((it) => ({ ...it, id: crypto.randomUUID(), userId: owner.id }));
	await db.insert(label).values(labels);
	const now = Date.now();
	for (const [index, { title, body, pinned, label: name }] of NOTES.entries()) {
		await save(db, owner, {
			id: crypto.randomUUID(),
			base: 0,
			edit: crypto.randomUUID(),
			sent: [],
			at: now - index * 60_000,
			text: { title, body },
			pinned,
			labels: labels.filter((it) => it.name === name).map(({ id }) => id),
		});
	}
}
