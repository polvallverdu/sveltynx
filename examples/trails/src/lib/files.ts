import { Directory, File, Paths } from "@sveltynx/file-system";
import { device } from "sveltynx/device";
import { samples } from "./samples/photos.ts";

/** The phone backs this folder up. It may empty the cache, where the camera and the recorder write. */
const folder = () => new Directory(Paths.document, "hikes");

/**
 * Keeps a photo or a sound, and gives the name that the database has it by. A browser has no folder
 * for an app, so there the name is the file itself, as a `data:` address.
 */
export async function keep(uri: string): Promise<string> {
	if (device.platform === "web") return uri.startsWith("data:") ? uri : dataUrl(uri);
	folder().create({ intermediates: true, idempotent: true });
	const file = new File(uri);
	const name = `${crypto.randomUUID()}${file.extension}`;
	await file.move(new File(folder(), name));
	return name;
}

/** Not kept in the database as it is, as an update of the app may move the folder. */
export const addressOf = (name: string): string =>
	name.startsWith("data:") ? name : new File(folder(), name).uri;

/** The picture of a photo: one that came with the app, or one that the hiker took. */
export const pictureOf = (name: string): string => samples[name]?.src ?? addressOf(name);

export function forget(name: string): void {
	if (samples[name] || device.platform === "web") return;
	const file = new File(folder(), name);
	if (file.exists) file.delete();
}

async function dataUrl(address: string): Promise<string> {
	const blob = await (await fetch(address)).blob();
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result));
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(blob);
	});
}
