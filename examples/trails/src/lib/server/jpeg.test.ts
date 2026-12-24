/// <reference types="bun" />
import { expect, test } from "bun:test";
import { cleanJpeg } from "./jpeg.ts";

// It says where it was taken four times: in its Exif and XMP data, in a comment, and in the Exif data
// of a second photo behind it, as some phones write. It lies on its side, too.
const photo = await Bun.file(new URL("fixtures/with-place.jpg", import.meta.url)).bytes();
const textOf = (bytes: Uint8Array | undefined) => Buffer.from(bytes ?? []).toString("latin1");
/** The numbers of the place, as Exif has them: 42 degrees and 23 minutes. */
const PLACE = textOf(new Uint8Array(new Uint32Array([42, 1, 23, 1]).buffer));

test("a photo loses the place where it was taken, and still stands upright", () => {
	expect(textOf(photo).split(PLACE)).toHaveLength(3);
	expect(textOf(photo)).toContain("GPSLatitude");

	const clean = cleanJpeg(photo, 1280);
	for (const left of [PLACE, "GPS", "42", "MPF", "Example", "http"]) {
		expect(textOf(clean)).not.toContain(left);
	}
	// Turned by 90 degrees: the tag, its type, one of them, and 6.
	expect(textOf(clean)).toContain("\x01\x12\0\x03\0\0\0\x01\0\x06");
	expect(textOf(clean).match(/\xff\xd8\xff/g)).toHaveLength(1);
	expect(cleanJpeg(clean as Uint8Array, 1280)).toEqual(clean as Uint8Array);
});

test("the picture itself stays as it was", () => {
	const picture = (bytes: Uint8Array) => {
		const text = textOf(bytes);
		return text.slice(text.indexOf("\xff\xdb"), text.indexOf("\xff\xd9") + 2);
	};
	expect(picture(cleanJpeg(photo, 1280) as Uint8Array)).toBe(picture(photo));
});

test("takes nothing but whole JPEGs", () => {
	const html = new TextEncoder().encode("<script>alert(1)</script>");
	for (const wrong of [
		new Uint8Array(),
		html,
		new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
		new Uint8Array([0xff, 0xd8, ...html]),
		photo.subarray(0, 1200),
	]) {
		expect(cleanJpeg(wrong, 1280)).toBeUndefined();
	}
	// As small as a file, and as large as 96 screens in the memory.
	expect(cleanJpeg(photo, 80)).toBeUndefined();
});
