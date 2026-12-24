import { and, eq, inArray, lt, sql, sum } from "drizzle-orm";
import type { Database } from "./db.ts";
import { count, DAILY, DAY, DAYS, LARGEST_PICTURE, limitsOf } from "./limits.ts";
import { type Owner, Refused } from "./save.ts";
import { notePicture, picture } from "./schema.ts";

/** The parts of R2 and of Cloudflare Images that are used, so that a test can have its own. */
export interface Stores {
	bucket: Pick<R2Bucket, "get" | "put" | "delete">;
	images: Pick<ImagesBinding, "input" | "info">;
}

const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif"];
const LARGE = 1600;
const SMALL = 480;

/** The keys in R2. An id is random, and the row in the database says whose it is. */
const large = (id: string) => id;
const small = (id: string) => `${id}-small`;

/**
 * Keeps a picture in two sizes. Making them again also takes out what a camera writes into a photo,
 * such as the place.
 */
export async function keep(db: Database, { bucket, images }: Stores, owner: Owner, file: File) {
	if (!TYPES.includes(file.type))
		throw new Refused("This kind of picture does not work. Try a photo");
	if (file.size > LARGEST_PICTURE) throw new Refused("The picture is larger than 10 MB");
	const [used] = await db
		.select({ size: sum(picture.size).mapWith(Number) })
		.from(picture)
		.where(eq(picture.userId, owner.id));
	if ((used?.size ?? 0) >= limitsOf(owner).pictures) {
		throw new Refused("There is no more room for pictures. Delete some, and empty the bin");
	}

	const shrink = async (width: number, quality: number) => {
		const made = await images
			.input(file.stream())
			.transform({ width, height: width, fit: "scale-down" })
			.output({ format: "image/webp", quality });
		return made.response().arrayBuffer();
	};
	let bytes: ArrayBuffer[];
	let measured: { width: number; height: number };
	try {
		bytes = await Promise.all([shrink(LARGE, 82), shrink(SMALL, 75)]);
		const info = await images.info(new Blob([bytes[0] as ArrayBuffer]).stream());
		if (!("width" in info)) throw new Error("It has no size");
		measured = { width: info.width, height: info.height };
	} catch (error) {
		console.error("A picture could not be read", error);
		throw new Refused("The picture could not be read. Try another one");
	}
	const size = bytes.reduce((all, { byteLength }) => all + byteLength, 0);
	if (!(await count(db, "pictures", size, DAILY.pictures))) {
		throw new Refused("Too many pictures were added today. Try it again tomorrow");
	}

	const id = crypto.randomUUID();
	// First the row: a file without one would never be found again.
	await db.insert(picture).values({ id, userId: owner.id, size, added: Date.now() });
	const httpMetadata = { contentType: "image/webp" };
	await Promise.all(
		[large, small].map((key, index) =>
			bucket.put(key(id), bytes[index] as ArrayBuffer, { httpMetadata }),
		),
	);
	return { id, ...measured };
}

/** The picture, if it is the owner's. */
export async function open(
	db: Database,
	{ bucket }: Pick<Stores, "bucket">,
	owner: Owner,
	id: string,
	isSmall: boolean,
) {
	const [found] = await db
		.select({ id: picture.id })
		.from(picture)
		.where(and(eq(picture.id, id), eq(picture.userId, owner.id)));
	return found ? bucket.get(isSmall ? small(id) : large(id)) : null;
}

/** R2 deletes 1,000 files at once, and a statement of D1 takes 100 values. */
const AT_ONCE = 90;

async function remove(db: Database, bucket: Stores["bucket"], ids: string[]): Promise<void> {
	if (!ids.length) return;
	await bucket.delete(ids.flatMap((id) => [large(id), small(id)]));
	await db.delete(picture).where(inArray(picture.id, ids));
}

/** Everything that a person has in R2. The database forgets the rest with the user. */
export async function removeAll(db: Database, bucket: Stores["bucket"], owner: Owner) {
	for (;;) {
		const found = await db
			.select({ id: picture.id })
			.from(picture)
			.where(eq(picture.userId, owner.id))
			.limit(AT_ONCE);
		await remove(
			db,
			bucket,
			found.map(({ id }) => id),
		);
		if (found.length < AT_ONCE) return;
	}
}

/** The pictures that no note shows. A new one gets a day, as its note may not be saved yet. */
export async function removeUnused(db: Database, bucket: Stores["bucket"], now: number) {
	const found = await db
		.select({ id: picture.id })
		.from(picture)
		.leftJoin(notePicture, eq(notePicture.pictureId, picture.id))
		.where(and(lt(picture.added, now - DAYS.picture * DAY), sql`${notePicture.noteId} IS NULL`))
		.limit(AT_ONCE);
	await remove(
		db,
		bucket,
		found.map(({ id }) => id),
	);
	return found.length;
}
