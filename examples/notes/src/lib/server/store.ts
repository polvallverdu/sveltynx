/** The example's database: one JSON file. A real app has a real one here. */
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const FILE = path.resolve(".data/notes.json");

export interface User {
	name: string;
}

interface StoredNote {
	id: string;
	/** Whose it is. */
	user: string;
	title: string;
	body: string;
	pinned: boolean;
	changed: number;
}

interface Data {
	users: Record<string, { salt: string; hash: string }>;
	/** The name of the user of each session. */
	sessions: Record<string, string>;
	notes: StoredNote[];
}

const data: Data = fs.existsSync(FILE)
	? JSON.parse(fs.readFileSync(FILE, "utf8"))
	: { users: {}, sessions: {}, notes: [] };

function save() {
	fs.mkdirSync(path.dirname(FILE), { recursive: true });
	fs.writeFileSync(`${FILE}.new`, JSON.stringify(data));
	fs.renameSync(`${FILE}.new`, FILE);
}

const hash = (password: string, salt: string) => scryptSync(password, salt, 32).toString("hex");

/** Makes the account if the name is free. Returns a session, or null for a wrong password. */
export function signIn(name: string, password: string): string | null {
	const known = Object.hasOwn(data.users, name) ? data.users[name] : undefined;
	if (known) {
		const given = Buffer.from(hash(password, known.salt));
		if (!timingSafeEqual(given, Buffer.from(known.hash))) return null;
	} else {
		const salt = randomBytes(16).toString("hex");
		data.users[name] = { salt, hash: hash(password, salt) };
	}
	const session = randomBytes(32).toString("hex");
	data.sessions[session] = name;
	save();
	return session;
}

export function signOut(session: string) {
	delete data.sessions[session];
	save();
}

export const userOf = (session: string | undefined): User | null =>
	session && Object.hasOwn(data.sessions, session) ? { name: data.sessions[session] } : null;

const PAGE = 50;

/** A part of the user's notes, newest first. `after` is how many the app has already. */
export function listNotes(user: User, { query = "", after = 0 } = {}) {
	const wanted = query.trim().toLowerCase();
	const all = data.notes
		.filter((note) => note.user === user.name)
		.filter((note) => !wanted || `${note.title}\n${note.body}`.toLowerCase().includes(wanted))
		.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.changed - a.changed);
	return {
		total: all.length,
		notes: all.slice(after, after + PAGE).map(({ id, title, body, pinned, changed }) => ({
			id,
			title,
			pinned,
			preview: body.slice(0, 100).replace(/\s+/g, " "),
			changed: new Date(changed),
		})),
	};
}

export function getNote(user: User, id: string) {
	const note = data.notes.find((note) => note.id === id && note.user === user.name);
	return note && { ...note, changed: new Date(note.changed) };
}

/** Changes the user's note with this id, or makes a new one. */
export function saveNote(
	user: User,
	id: string | undefined,
	content: Pick<StoredNote, "title" | "body" | "pinned">,
) {
	const changed = Date.now();
	const note = data.notes.find((note) => note.id === id && note.user === user.name);
	if (note) Object.assign(note, content, { changed });
	else {
		data.notes.push({
			id: randomBytes(8).toString("hex"),
			user: user.name,
			...content,
			changed,
		});
	}
	save();
}

export function removeNote(user: User, id: string) {
	data.notes = data.notes.filter((note) => note.id !== id || note.user !== user.name);
	save();
}

const THINGS = ["Groceries", "Trip to Lisbon", "Book ideas", "Meeting", "Recipe", "Gift list"];

/** For trying a long list. */
export function addSamples(user: User, count: number) {
	const now = Date.now();
	for (let index = 0; index < count; index++) {
		data.notes.push({
			id: randomBytes(8).toString("hex"),
			user: user.name,
			title: `${THINGS[index % THINGS.length]} ${index + 1}`,
			body: `Sample note ${index + 1}.\n\nIt has a few lines,\nso there is something to read.`,
			pinned: false,
			changed: now - (index + 1) * 3_600_000,
		});
	}
	save();
}
