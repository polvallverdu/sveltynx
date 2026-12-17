import { NativeError } from "sveltynx/module";
import type { ImagePickerOptions, MediaType, MediaTypeOptions } from "./types.js";

const OLD: Record<MediaTypeOptions, MediaType[]> = {
	All: ["images", "videos"],
	Images: ["images"],
	Videos: ["videos"],
};

const refuse = (message: string): never => {
	throw new NativeError("ERR_INVALID_ARGUMENT", message);
};

/** The options with nothing to guess, or an error for what cannot be. */
export function check(options: ImagePickerOptions) {
	const { mediaTypes = "images", quality = 1, selectionLimit = 0, videoMaxDuration = 0 } = options;
	const types =
		typeof mediaTypes === "string" ? (OLD[mediaTypes as "All"] ?? [mediaTypes]) : mediaTypes;
	for (const type of types as string[]) {
		if (type !== "images" && type !== "videos") {
			refuse(`mediaTypes can have "images" and "videos", and has "${type}"`);
		}
	}
	if (!types.length) refuse("mediaTypes needs a type");
	if (!(quality >= 0 && quality <= 1)) refuse(`quality has to be from 0 to 1, and is ${quality}`);
	if (!(selectionLimit >= 0)) refuse(`selectionLimit cannot be ${selectionLimit}`);
	if (!(videoMaxDuration >= 0)) refuse(`videoMaxDuration cannot be ${videoMaxDuration}`);
	if (options.allowsEditing && options.allowsMultipleSelection) {
		refuse("allowsEditing works for one picture, so not with allowsMultipleSelection");
	}
	return {
		...options,
		mediaTypes: types as MediaType[],
		quality,
		selectionLimit,
		videoMaxDuration,
	};
}
