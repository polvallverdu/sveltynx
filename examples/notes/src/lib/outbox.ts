import { createSubscriber } from "svelte/reactivity";
import type { Note, Place, Row, Saved } from "./note.ts";
import type { Change } from "./note-schema.ts";
import { glance } from "./text.ts";

/** What the person can change. */
export type Content = Pick<Note, "title" | "body" | "pinned" | "place" | "labels">;

/** What was written and not answered by the server yet. */
interface Draft {
	edit: string;
	/** Edits that went out and got no answer. */
	sent: string[];
	/** Whether `edit` went out, so that new text needs a new one. */
	tried: boolean;
	/** What is different from the server's. */
	changes: { [Key in "text" | "pinned" | "place" | "labels"]?: true };
	/** Why the server does not want it. */
	refused?: string;
}

/** A note as this device has it. `version` is the server's that it was written on. */
interface Local {
	note: Note;
	draft?: Draft;
	/** When it was last seen here, to know which to forget first. */
	used: number;
}

export type State = "saved" | "saving" | "waiting" | "refused";

export interface Options {
	user: string;
	storage: Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">;
	/** Throws `Refused` if it makes no sense to try again, and anything else if it does. */
	send(change: Change): Promise<Saved>;
	/** For the tests, which do not want to wait. */
	later?(run: () => void, delay: number): () => void;
}

export class Refused extends Error {}

const PAUSE = 1_500;
const LONGEST_PAUSE = 8_000;
const RETRIES = [2_000, 5_000, 15_000, 30_000, 60_000];
/** How many notes stay readable without a connection. */
const KEPT = 200;

const timeout = (run: () => void, delay: number) => {
	const timer = setTimeout(run, delay);
	return () => clearTimeout(timer);
};

/**
 * What was written goes in here first, and from here to the server. It is on the device before
 * anything else happens, so a lost connection or a closed app costs no letter. It also keeps the last
 * notes that were seen, to read them without a connection.
 *
 * There is one for each person, and in a browser one in each tab. Each writes its drafts under a name
 * of its own, so two tabs do not write over each other.
 */
export class Outbox {
	readonly user: string;
	readonly #options: Required<Options>;
	readonly #notes = new Map<string, Local>();
	/** The notes that are open in an editor. */
	readonly #open = new Set<Opened>();
	/** What was saved after the lists were asked for. */
	readonly #fresh = new Map<string, number>();
	/** The name that each note has in the storage. */
	readonly #names = new WeakMap<Local, string>();
	readonly #prefix: string;
	readonly #tab = crypto.randomUUID();
	#subscribe: () => void;
	#update = () => {};
	#cancel = () => {};
	#firstChange = 0;
	#failures = 0;
	#sending: Promise<void> | undefined;

	constructor(options: Options) {
		this.#options = { later: timeout, ...options };
		this.user = options.user;
		this.#prefix = `notes:${options.user}:`;
		this.#subscribe = createSubscriber((update) => {
			this.#update = update;
			return () => {
				this.#update = () => {};
			};
		});
		this.#load();
	}

	// What is on the device

	#load(): void {
		const { storage } = this.#options;
		const names = Array.from({ length: storage.length }, (_, index) => storage.key(index));
		const drafts: Local[] = [];
		for (const name of names) {
			if (!name?.startsWith(this.#prefix)) continue;
			const local = read(storage.getItem(name));
			if (!local) continue;
			if (!local.draft) this.#notes.set(local.note.id, local);
			else {
				drafts.push(local);
				this.#names.set(local, name);
			}
		}
		// The app was closed, or another tab, before these were sent. The newest goes on as it was. An
		// older one of the same note goes to the server as a text of its own.
		drafts.sort((a, b) => b.note.changed - a.note.changed);
		const strays: Local[] = [];
		for (const local of drafts) {
			if (this.#notes.get(local.note.id)?.draft) strays.push(local);
			else {
				this.#notes.set(local.note.id, local);
				this.#keep(local);
			}
		}
		for (const stray of strays) this.#sendStray(stray);
		if (drafts.length) this.#plan(0);
	}

	#name = ({ note, draft }: Local) => this.#prefix + (draft ? `${note.id}:${this.#tab}` : note.id);

	/** Writes a note to the device, under the name that fits what it is now. */
	#keep(local: Local): void {
		const { storage } = this.#options;
		const name = this.#name(local);
		const before = this.#names.get(local);
		const text = JSON.stringify(local);
		try {
			storage.setItem(name, text);
		} catch (error) {
			// The browser gives no more room. What was only read can go.
			for (const other of [...this.#notes.values()]) if (!other.draft) this.#drop(other);
			if (!local.draft) return;
			try {
				// There may be room for one of them, and not for the old and the new.
				if (before && before !== name) storage.removeItem(before);
				storage.setItem(name, text);
			} catch {
				console.error("There is no room on this device for what was written", error);
				return;
			}
		}
		this.#names.set(local, name);
		// Only now, so that there is no moment without it.
		if (before && before !== name) storage.removeItem(before);
	}

	#drop(local: Local): void {
		this.#options.storage.removeItem(this.#names.get(local) ?? this.#name(local));
		if (this.#notes.get(local.note.id) === local) this.#notes.delete(local.note.id);
	}

	/** Takes everything of this person from the device. */
	clear(): void {
		this.#cancel();
		for (const local of [...this.#notes.values()]) this.#drop(local);
		this.#update();
	}

	// What the screens read

	/** The note as this device knows it, with what was written last. */
	get(id: string): Note | undefined {
		this.#subscribe();
		return this.#notes.get(id)?.note;
	}

	/**
	 * For an editor that opens a note. If two devices wrote in it, what is written here goes on in its
	 * twin, and `id` is the twin's from then on.
	 */
	open(id: string): Opened {
		const opened = new Opened(id, this.#subscribe, () => this.#open.delete(opened));
		this.#open.add(opened);
		return opened;
	}

	state(id: string): State {
		this.#subscribe();
		const draft = this.#notes.get(id)?.draft;
		if (!draft) return "saved";
		if (draft.refused) return "refused";
		return this.#failures ? "waiting" : "saving";
	}

	refusal(id: string): string | undefined {
		this.#subscribe();
		return this.#notes.get(id)?.draft?.refused;
	}

	/** How many notes the server does not have as they are here. */
	get waiting(): number {
		this.#subscribe();
		return [...this.#notes.values()].filter(({ draft }) => draft).length;
	}

	/** Whether the last try did not reach the server. */
	get isOffline(): boolean {
		this.#subscribe();
		return this.#failures > 0;
	}

	/**
	 * A list as it is with what was written here. `rows` is the server's answer, and without one it is
	 * every note that this device has.
	 */
	arrange(rows: readonly Row[] | undefined, place: Place, label?: string): Row[] {
		this.#subscribe();
		const list = new Map((rows ?? []).map((row) => [row.id, row]));
		for (const { note, draft } of this.#notes.values()) {
			const { id } = note;
			if (!draft && rows && !this.#fresh.has(id)) continue;
			if (note.place === place && (!label || note.labels.includes(label)))
				list.set(id, toRow(note));
			else list.delete(id);
		}
		return [...list.values()].sort(
			(a, b) =>
				Number(b.pinned) - Number(a.pinned) || b.changed - a.changed || (a.id < b.id ? 1 : -1),
		);
	}

	// What the server says

	/** Remembers what the server answered. What was written here meanwhile goes first. */
	see(note: Note): void {
		const local = this.#notes.get(note.id);
		// The answer may have been on its way when this device saved.
		if (local?.draft || (local && local.note.version > note.version)) return;
		if (local && Date.now() - (this.#fresh.get(note.id) ?? 0) < 3_000) return;
		if (local && isSame(local.note, note)) {
			local.used = Date.now();
			return;
		}
		const next: Local = { note: { ...note }, used: Date.now() };
		this.#notes.set(note.id, next);
		this.#keep(next);
		this.#forgetOld();
		this.#update();
	}

	/** The lists were asked for again at that time, so they have what was saved before. */
	listed(at: number): void {
		for (const [id, saved] of this.#fresh) if (saved < at) this.#fresh.delete(id);
	}

	/** The server does not have this note any more. */
	gone(id: string): void {
		const local = this.#notes.get(id);
		if (!local || local.draft || this.#fresh.has(id)) return;
		this.#drop(local);
		this.#update();
	}

	#forgetOld(): void {
		const read = [...this.#notes.values()].filter(({ draft }) => !draft);
		if (read.length <= KEPT) return;
		read.sort((a, b) => a.used - b.used);
		for (const local of read.slice(0, read.length - KEPT)) this.#drop(local);
	}

	// Writing

	/** Changes the note that is on the screen, or starts one. It is on the device when this returns. */
	change(shown: Note, content: Partial<Content>): void {
		const { id } = shown;
		const old = this.#notes.get(id);
		const note = old?.note ?? { ...shown };
		const draft: Draft = old?.draft ?? {
			edit: crypto.randomUUID(),
			sent: [],
			tried: false,
			changes: {},
		};
		// A new note is made by whatever comes first, also by a label.
		const isText =
			(!note.version && !old) ||
			(content.title !== undefined && content.title !== note.title) ||
			(content.body !== undefined && content.body !== note.body);
		if (isText) {
			// One edit is always the same text. Another tab may have taken this one over.
			if (draft.tried) draft.sent = [...draft.sent, draft.edit].slice(-80);
			draft.edit = crypto.randomUUID();
			draft.tried = false;
			draft.changes.text = true;
			note.changed = Date.now();
			// The server takes it out of the bin too.
			if (note.place === "bin") note.place = "notes";
		}
		for (const key of ["pinned", "place", "labels"] as const) {
			if (content[key] !== undefined) draft.changes[key] = true;
		}
		if (!Object.keys(draft.changes).length) return;
		draft.refused = undefined;
		const local: Local = old ?? { note, used: 0 };
		local.note = { ...note, ...content };
		local.draft = draft;
		local.used = Date.now();
		this.#notes.set(id, local);
		this.#keep(local);
		this.#firstChange ||= Date.now();
		const isLate = Date.now() - this.#firstChange > LONGEST_PAUSE;
		this.#plan(isText && !isLate ? PAUSE : 0);
		this.#update();
	}

	#plan(delay: number): void {
		this.#cancel();
		this.#cancel = this.#options.later(() => void this.flush(), delay);
	}

	/** Sends what waits, one note after the other. */
	flush(): Promise<void> {
		this.#cancel();
		this.#sending ??= this.#sendAll().finally(() => {
			this.#sending = undefined;
		});
		return this.#sending;
	}

	async #sendAll(): Promise<void> {
		this.#firstChange = 0;
		const waiting = () => [...this.#notes.values()].filter(({ draft }) => draft && !draft.refused);
		for (const local of waiting()) {
			if (!(await this.#sendOne(local))) {
				const delay = RETRIES[Math.min(this.#failures, RETRIES.length - 1)] ?? 0;
				this.#failures++;
				this.#update();
				this.#plan(delay);
				return;
			}
			this.#failures = 0;
			this.#update();
		}
		// Somebody went on writing meanwhile.
		if (waiting().length) this.#plan(PAUSE);
	}

	/** Gives `false` if the server could not be reached. */
	async #sendOne(local: Local): Promise<boolean> {
		const draft = local.draft as Draft;
		const sent = local.note;
		const changes = { ...draft.changes };
		draft.tried = true;
		// The server may get it and the answer not arrive here, also because the app ends.
		this.#keep(local);
		let saved: Saved;
		try {
			saved = await this.#options.send(toChange(local));
		} catch (error) {
			if (!(error instanceof Refused)) return false;
			draft.refused = error.message;
			this.#keep(local);
			return true;
		}
		const { note } = local;
		// What was changed while it was on its way still has to go.
		const left: Draft["changes"] = {};
		if (note.title !== sent.title || note.body !== sent.body) left.text = true;
		for (const key of ["pinned", "place", "labels"] as const) {
			if (note[key] !== sent[key] || (local.draft?.changes[key] && !changes[key])) left[key] = true;
		}
		if (saved.id !== note.id) {
			this.#notes.delete(note.id);
			for (const opened of this.#open) opened.move(note.id, saved.id);
			this.#notes.set(saved.id, local);
		}
		// Without a text of its own in it, the answer may be about a text that is not here.
		local.note = changes.text ? { ...note, ...saved } : note;
		local.draft = Object.keys(left).length
			? {
					edit: left.text ? crypto.randomUUID() : draft.edit,
					sent: [],
					tried: false,
					changes: left,
				}
			: undefined;
		this.#fresh.set(saved.id, Date.now());
		this.#keep(local);
		return true;
	}

	/** An older text that another tab left behind. */
	async #sendStray(stray: Local): Promise<void> {
		try {
			const saved = await this.#options.send(toChange(stray));
			this.#options.storage.removeItem(this.#names.get(stray) ?? "");
			this.#fresh.set(saved.id, Date.now());
			this.#update();
		} catch {
			// It stays on the device, and goes the next time that the app starts.
		}
	}
}

class Opened {
	#id: string;
	readonly #subscribe: () => void;
	readonly close: () => void;

	constructor(id: string, subscribe: () => void, close: () => void) {
		this.#id = id;
		this.#subscribe = subscribe;
		this.close = close;
	}
	get id(): string {
		this.#subscribe();
		return this.#id;
	}
	move(from: string, to: string): void {
		if (this.#id === from) this.#id = to;
	}
}

/** A note that nobody wrote in yet. */
export const blank = (id: string): Note => ({
	id,
	title: "",
	body: "",
	pinned: false,
	place: "notes",
	labels: [],
	version: 0,
	twinOf: null,
	changed: Date.now(),
});

function toRow({ body, ...note }: Note): Row {
	return { ...note, ...glance({ title: note.title, body }) };
}

const isSame = (one: Note, other: Note) =>
	(Object.keys(other) as (keyof Note)[]).every((key) => `${one[key]}` === `${other[key]}`);

function toChange({ note, draft }: Local): Change {
	const { edit, sent, changes } = draft as Draft;
	return {
		id: note.id,
		base: note.version,
		edit,
		sent,
		at: note.changed,
		...(changes.text && { text: { title: note.title, body: note.body } }),
		...(changes.pinned && { pinned: note.pinned }),
		...(changes.place && { place: note.place }),
		...(changes.labels && { labels: note.labels }),
	};
}

function read(text: string | null): Local | undefined {
	try {
		return text ? JSON.parse(text) : undefined;
	} catch {
		return undefined;
	}
}
