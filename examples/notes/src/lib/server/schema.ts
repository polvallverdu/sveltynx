import { relations } from "drizzle-orm";
import {
	index,
	integer,
	primaryKey,
	sqliteTable,
	text,
	uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { PLACES } from "../note.ts";
import type { Glance } from "../text.ts";

const time = (name: string) => integer(name, { mode: "timestamp_ms" });
const now = () => new Date();

/* What Better Auth keeps. The names of the fields are its own. */

export const user = sqliteTable(
	"user",
	{
		id: text().primaryKey(),
		name: text().notNull(),
		email: text().notNull().unique(),
		emailVerified: integer({ mode: "boolean" }).notNull().default(false),
		image: text(),
		/** Someone who writes without an account. */
		isAnonymous: integer({ mode: "boolean" }).default(false),
		createdAt: time("createdAt").notNull().$defaultFn(now),
		updatedAt: time("updatedAt").notNull().$defaultFn(now),
	},
	(table) => [index("user_guests").on(table.isAnonymous, table.createdAt)],
);

const ofUser = () =>
	text()
		.notNull()
		.references(() => user.id, { onDelete: "cascade" });

export const session = sqliteTable(
	"session",
	{
		id: text().primaryKey(),
		token: text().notNull().unique(),
		userId: ofUser(),
		expiresAt: time("expiresAt").notNull(),
		ipAddress: text(),
		userAgent: text(),
		createdAt: time("createdAt").notNull().$defaultFn(now),
		updatedAt: time("updatedAt").notNull().$defaultFn(now),
	},
	(table) => [index("session_user").on(table.userId)],
);

export const account = sqliteTable(
	"account",
	{
		id: text().primaryKey(),
		accountId: text().notNull(),
		providerId: text().notNull(),
		userId: ofUser(),
		accessToken: text(),
		refreshToken: text(),
		idToken: text(),
		accessTokenExpiresAt: time("accessTokenExpiresAt"),
		refreshTokenExpiresAt: time("refreshTokenExpiresAt"),
		scope: text(),
		/** Made from the password with scrypt. The password itself is nowhere. */
		password: text(),
		createdAt: time("createdAt").notNull().$defaultFn(now),
		updatedAt: time("updatedAt").notNull().$defaultFn(now),
	},
	(table) => [index("account_user").on(table.userId)],
);

export const verification = sqliteTable(
	"verification",
	{
		id: text().primaryKey(),
		identifier: text().notNull(),
		value: text().notNull(),
		expiresAt: time("expiresAt").notNull(),
		createdAt: time("createdAt").notNull().$defaultFn(now),
		updatedAt: time("updatedAt").notNull().$defaultFn(now),
	},
	(table) => [index("verification_identifier").on(table.identifier)],
);

/* The notes. Migration 0001 adds the table for searching them, which Drizzle has no words for. */

export const note = sqliteTable(
	"note",
	{
		/** For the search, which knows a note by its number. */
		number: integer().primaryKey(),
		/** Made by the device, so a note exists before the server hears of it. */
		id: text().notNull().unique(),
		userId: ofUser(),
		title: text().notNull(),
		body: text().notNull(),
		/** What the list shows, so that it does not read every text. */
		glance: text({ mode: "json" }).$type<Glance>().notNull(),
		place: text({ enum: PLACES }).notNull().default("notes"),
		pinned: integer({ mode: "boolean" }).notNull().default(false),
		version: integer().notNull().default(1),
		/** The edit that wrote this text. */
		edit: text().notNull(),
		twinOf: text(),
		changed: integer().notNull(),
		/** When it went into the bin, which is emptied after a while. */
		binned: integer(),
	},
	(table) => [
		index("note_list").on(table.userId, table.place, table.pinned, table.changed),
		index("note_binned").on(table.binned),
	],
);

const ofNote = () =>
	text()
		.notNull()
		.references(() => note.id, { onDelete: "cascade" });

export const label = sqliteTable(
	"label",
	{ id: text().primaryKey(), userId: ofUser(), name: text().notNull(), color: integer().notNull() },
	(table) => [uniqueIndex("label_name").on(table.userId, table.name)],
);

export const noteLabel = sqliteTable(
	"note_label",
	{
		noteId: ofNote(),
		labelId: text()
			.notNull()
			.references(() => label.id, { onDelete: "cascade" }),
	},
	(table) => [
		primaryKey({ columns: [table.noteId, table.labelId] }),
		index("note_label_label").on(table.labelId),
	],
);

/** What is in R2, under the same id. Nobody gets a picture without its row here. */
export const picture = sqliteTable(
	"picture",
	{
		id: text().primaryKey(),
		userId: ofUser(),
		/** In bytes, with the small one. */
		size: integer().notNull(),
		added: integer().notNull(),
	},
	(table) => [index("picture_user").on(table.userId), index("picture_added").on(table.added)],
);

/** Which notes show a picture. One that no note shows is deleted after a day. */
export const notePicture = sqliteTable(
	"note_picture",
	{
		noteId: ofNote(),
		pictureId: text()
			.notNull()
			.references(() => picture.id, { onDelete: "cascade" }),
	},
	(table) => [
		primaryKey({ columns: [table.noteId, table.pictureId] }),
		index("note_picture_picture").on(table.pictureId),
	],
);

/** How much the whole website did today, for the limits in `limits.ts`. */
export const usage = sqliteTable(
	"usage",
	{ day: text().notNull(), what: text().notNull(), amount: integer().notNull() },
	(table) => [primaryKey({ columns: [table.day, table.what] })],
);

/* Better Auth asks for a session and its user at once with these. */
export const userRelations = relations(user, ({ many }) => ({
	sessions: many(session),
	accounts: many(account),
}));
export const sessionRelations = relations(session, ({ one }) => ({
	user: one(user, { fields: [session.userId], references: [user.id] }),
}));
export const accountRelations = relations(account, ({ one }) => ({
	user: one(user, { fields: [account.userId], references: [user.id] }),
}));
