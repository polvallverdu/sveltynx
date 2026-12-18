import { expect, test } from "bun:test";
import zlib from "node:zlib";
import { blank, crop, draw, readPng, resize, round, writePng } from "../src/image.js";

const chunk = (type: string, data: Buffer) => {
	const body = Buffer.concat([Buffer.from(type), data]);
	const [length, crc] = [Buffer.alloc(4), Buffer.alloc(4)];
	length.writeUInt32BE(data.length);
	crc.writeUInt32BE(zlib.crc32(body));
	return Buffer.concat([length, body, crc]);
};
/** A PNG as other programs write it: any type and depth, its rows already filtered by `filter`. */
const png = (
	width: number,
	height: number,
	depth: number,
	type: number,
	rows: Buffer,
	extra: Buffer[] = [],
) => {
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header[8] = depth;
	header[9] = type;
	return Buffer.concat([
		Buffer.from("\x89PNG\r\n\x1a\n", "latin1"),
		chunk("IHDR", header),
		...extra,
		chunk("IDAT", zlib.deflateSync(rows)),
		chunk("IEND", Buffer.alloc(0)),
	]);
};

test("reads what it writes", () => {
	const image = blank(5, 3, [10, 20, 30, 255]);
	image.data.set([200, 100, 50, 40], 4 * 7);
	const again = readPng(writePng(image));
	expect(again.width).toBe(5);
	expect(again.height).toBe(3);
	expect([...again.data]).toEqual([...image.data]);
	// Without alpha when nothing is clear.
	expect(writePng(blank(2, 2, [1, 2, 3, 255]))[25]).toBe(2);
});

test("reads palettes, gray, 16 bits and every filter", () => {
	const palette = chunk("PLTE", Buffer.from([255, 0, 0, 0, 0, 255]));
	const clear = chunk("tRNS", Buffer.from([255, 0]));
	// Two bits a pixel: 0, 1, 1, 0. One row, no filter.
	const indexed = readPng(png(4, 1, 2, 3, Buffer.from([0, 0b00010100]), [palette, clear]));
	expect([...indexed.data]).toEqual([255, 0, 0, 255, 0, 0, 255, 0, 0, 0, 255, 0, 255, 0, 0, 255]);
	const gray16 = readPng(png(1, 1, 16, 0, Buffer.from([0, 0x80, 0xff])));
	expect([...gray16.data]).toEqual([128, 128, 128, 255]);
	// Sub, Up, Average and Paeth, on gray with alpha. Sums wrap at 256.
	const rows = Buffer.from([1, 10, 255, 5, 0, 2, 1, 0, 1, 0, 3, 4, 0, 4, 0, 4, 1, 1, 255, 2]);
	const filtered = readPng(png(2, 4, 8, 4, rows));
	expect([...filtered.data.subarray(0, 8)]).toEqual([10, 10, 10, 255, 15, 15, 15, 255]);
	expect([...filtered.data.subarray(8, 16)]).toEqual([11, 11, 11, 255, 16, 16, 16, 255]);
	expect(filtered.data[16]).toBe(9);
	expect(filtered.data[19]).toBe(127);
	expect(filtered.data[24]).toBe(10);
	expect(filtered.data[28]).toBe(15);
	expect(() => readPng(Buffer.from("not a picture"))).toThrow("not a PNG");
});

test("scales without dark edges around clear pixels", () => {
	const image = blank(4, 4);
	// White, and clear black around it.
	for (const at of [5, 6, 9, 10]) image.data.set([255, 255, 255, 255], at * 4);
	const small = resize(image, 2);
	expect([...small.data.subarray(0, 4)]).toEqual([255, 255, 255, 64]);
	const big = resize(blank(2, 2, [0, 128, 0, 255]), 7);
	expect([...big.data.subarray(0, 4)]).toEqual([0, 128, 0, 255]);
});

test("draws, crops and rounds", () => {
	const under = blank(4, 4, [0, 0, 255, 255]);
	const drawn = draw(under, blank(1, 1, [255, 0, 0, 128]), 1, 1, 2);
	expect([...drawn.data.subarray(20, 24)]).toEqual([128, 0, 127, 255]);
	expect([...drawn.data.subarray(0, 4)]).toEqual([0, 0, 255, 255]);
	expect(crop(drawn, 0.5).width).toBe(2);
	const rounded = round(blank(100, 100, [0, 0, 0, 255]), 0.5);
	expect(rounded.data[3]).toBe(0);
	expect(rounded.data[(50 * 100 + 50) * 4 + 3]).toBe(255);
});
