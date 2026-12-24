import { env } from "cloudflare:workers";
import { error, invalid, redirect } from "@sveltejs/kit";
import { and, eq } from "drizzle-orm";
import * as v from "valibot";
import { command, form, query } from "$app/server";
import { LONGEST_TEXT, LONGEST_TITLE, MOST_LABELS, PLACES } from "./note.ts";
import { Change, Color, Id, LabelName } from "./note-schema.ts";
import * as notes from "./server/notes.ts";
import { keep } from "./server/pictures.ts";
import { Refused, save } from "./server/save.ts";
import { label } from "./server/schema.ts";
import { isAllowed, signedIn } from "./server/visitor.ts";
import { parse, write } from "./text.ts";

/** Says what somebody can do something about. The rest is for the log. */
async function saying<Answer>(run: Promise<Answer>): Promise<Answer> {
	try {
		return await run;
	} catch (reason) {
		if (reason instanceof Refused) error(400, reason.message);
		throw reason;
	}
}

export const getNotes = query(
	v.object({
		place: v.picklist(PLACES),
		label: v.optional(Id),
		after: v.optional(v.object({ id: Id, pinned: v.boolean(), changed: v.number() })),
	}),
	(wanted) => {
		const { db, user } = signedIn();
		return notes.list(db, user, wanted);
	},
);

/** Null for a note that is not there, or is of somebody else. */
export const getNote = query(Id, (id) => {
	const { db, user } = signedIn();
	return notes.read(db, user, id);
});

export const findNotes = query(v.pipe(v.string(), v.maxLength(200)), (text) => {
	const { db, user } = signedIn();
	return notes.search(db, user, text);
});

export const getLabels = query(() => {
	const { db, user } = signedIn();
	return notes.labelsOf(db, user);
});

/** For `Outbox`, which sends what was written on the device. */
export const saveNote = command(Change, (change) => {
	const { db, user } = signedIn();
	return saying(save(db, user, change));
});

/** Deletes a note in the bin for good, or everything in it. */
export const forgetNotes = command(v.nullable(Id), async (id) => {
	const { db, user } = signedIn();
	await notes.forget(db, user, id ?? undefined);
});

export const addPicture = command(v.file(), async (file) => {
	const { db, user } = signedIn();
	if (!(await isAllowed(env.UPLOADS, user.id))) error(429, "Many pictures at once. Wait a minute");
	return saying(keep(db, { bucket: env.PICTURES, images: env.IMAGES }, user, file));
});

// Labels

export const addLabel = command(
	v.object({ id: Id, name: LabelName, color: Color }),
	async (wanted) => {
		const { db, user } = signedIn();
		const labels = await notes.labelsOf(db, user);
		if (labels.length >= MOST_LABELS) error(400, `There is room for ${MOST_LABELS} labels`);
		const rows = await db
			.insert(label)
			.values({ ...wanted, userId: user.id })
			.onConflictDoNothing()
			.returning();
		if (!rows.length) error(400, "There is a label with this name");
		void getLabels().refresh();
	},
);

export const changeLabel = command(
	v.object({ id: Id, name: LabelName, color: Color }),
	async ({ id, name, color }) => {
		const { db, user } = signedIn();
		const labels = await notes.labelsOf(db, user);
		if (labels.some((it) => it.name === name && it.id !== id)) {
			error(400, "There is a label with this name");
		}
		await db
			.update(label)
			.set({ name, color })
			.where(and(eq(label.id, id), eq(label.userId, user.id)));
		void getLabels().refresh();
	},
);

export const removeLabel = command(Id, async (id) => {
	const { db, user } = signedIn();
	await db.delete(label).where(and(eq(label.id, id), eq(label.userId, user.id)));
	void getLabels().refresh();
});

// Without JavaScript

const isSent = v.optional(v.string());

/** The whole note as one text. A button with `tick` also turns that line of the checklist. */
export const writePlain = form(
	v.object({
		id: Id,
		base: v.pipe(v.string(), v.toNumber(), v.integer(), v.minValue(0)),
		title: v.pipe(v.string(), v.maxLength(LONGEST_TITLE)),
		body: v.pipe(v.string(), v.maxLength(LONGEST_TEXT)),
		tick: isSent,
		remove: isSent,
	}),
	async ({ id, base, title, body, tick, remove }) => {
		const { db, user } = signedIn();
		const blocks = parse(body.replaceAll("\r\n", "\n"));
		const block = tick === undefined ? undefined : blocks[Number(tick)];
		if (block?.kind === "check") block.done = !block.done;
		const change = { id, base, edit: crypto.randomUUID(), sent: [], at: Date.now() };
		const saved = await save(db, user, {
			...change,
			text: { title, body: write(blocks) },
			place: remove === undefined ? undefined : "bin",
		}).catch((reason) => {
			if (reason instanceof Refused) invalid(reason.message);
			throw reason;
		});
		redirect(303, remove === undefined ? `/notes/${saved.id}` : "/");
	},
);
