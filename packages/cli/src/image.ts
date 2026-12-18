import fs from "node:fs";
import zlib from "node:zlib";

/** Pixels as red, green, blue and alpha, from 0 to 255, row by row. */
export interface Image {
	width: number;
	height: number;
	data: Uint8Array;
}

export type Rgba = [number, number, number, number];

export const parseColor = (hex: string): Rgba => [
	Number.parseInt(hex.slice(1, 3), 16),
	Number.parseInt(hex.slice(3, 5), 16),
	Number.parseInt(hex.slice(5, 7), 16),
	255,
];

export function blank(width: number, height: number, color: Rgba = [0, 0, 0, 0]): Image {
	const data = new Uint8Array(width * height * 4);
	for (let i = 0; i < data.length; i += 4) data.set(color, i);
	return { width, height, data };
}

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Reads a PNG of any color type, with 8 or 16 bits, or fewer in gray and palette ones. */
export function readPng(from: string | Buffer): Image {
	const name = typeof from === "string" ? from : "The picture";
	const bytes = typeof from === "string" ? fs.readFileSync(from) : from;
	if (!bytes.subarray(0, 8).equals(SIGNATURE)) throw new Error(`${name} is not a PNG`);
	let width = 0;
	let height = 0;
	let depth = 0;
	let type = 0;
	let interlaced = false;
	let palette: Buffer | undefined;
	let transparency: Buffer | undefined;
	const compressed: Buffer[] = [];
	for (let at = 8; at < bytes.length; ) {
		const length = bytes.readUInt32BE(at);
		const kind = bytes.toString("latin1", at + 4, at + 8);
		const body = bytes.subarray(at + 8, at + 8 + length);
		at += 12 + length;
		if (kind === "IHDR") {
			width = body.readUInt32BE(0);
			height = body.readUInt32BE(4);
			depth = body[8] as number;
			type = body[9] as number;
			interlaced = body[12] === 1;
		} else if (kind === "PLTE") palette = body;
		else if (kind === "tRNS") transparency = body;
		else if (kind === "IDAT") compressed.push(body);
		else if (kind === "IEND") break;
	}
	if (interlaced) throw new Error(`${name} is interlaced. Save it again without interlacing`);
	const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[type];
	if (!channels || !width || !height)
		throw new Error(`${name} is a PNG of a kind that is not read`);
	const raw = zlib.inflateSync(Buffer.concat(compressed));
	const bitsPerPixel = channels * depth;
	const stride = Math.ceil((width * bitsPerPixel) / 8);
	const step = Math.max(1, bitsPerPixel / 8);
	const rows = Buffer.alloc(stride * height);
	let previous = Buffer.alloc(stride);
	for (let y = 0; y < height; y++) {
		const filter = raw[y * (stride + 1)];
		const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
		const out = rows.subarray(y * stride, (y + 1) * stride);
		for (let x = 0; x < stride; x++) {
			const a = x >= step ? (out[x - step] as number) : 0;
			const b = previous[x] as number;
			const c = x >= step ? (previous[x - step] as number) : 0;
			const value = line[x] as number;
			let add = 0;
			if (filter === 1) add = a;
			else if (filter === 2) add = b;
			else if (filter === 3) add = (a + b) >> 1;
			else if (filter === 4) {
				const p = a + b - c;
				const pa = Math.abs(p - a);
				const pb = Math.abs(p - b);
				const pc = Math.abs(p - c);
				add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
			}
			out[x] = (value + add) & 0xff;
		}
		previous = out;
	}
	// One sample, scaled to 8 bits.
	const sample = (y: number, index: number): number => {
		const row = y * stride;
		if (depth === 8) return rows[row + index] as number;
		if (depth === 16) return rows[row + index * 2] as number;
		const bits = index * depth;
		const byte = rows[row + (bits >> 3)] as number;
		const value = (byte >> (8 - depth - (bits & 7))) & ((1 << depth) - 1);
		return type === 3 ? value : Math.round((value * 255) / ((1 << depth) - 1));
	};
	// The color that tRNS makes clear, in gray and color pictures.
	const clear =
		transparency && (type === 0 || type === 2)
			? Array.from({ length: type === 0 ? 1 : 3 }, (_, i) => transparency.readUInt16BE(i * 2))
			: undefined;
	const sixteen = (y: number, index: number) =>
		depth === 16 ? rows.readUInt16BE(y * stride + index * 2) : sample(y, index);
	const data = new Uint8Array(width * height * 4);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const at = (y * width + x) * 4;
			const first = x * channels;
			let pixel: Rgba;
			if (type === 3) {
				const index = sample(y, first);
				const color = palette?.subarray(index * 3, index * 3 + 3) ?? Buffer.alloc(3);
				pixel = [color[0] ?? 0, color[1] ?? 0, color[2] ?? 0, transparency?.[index] ?? 255];
			} else if (type === 0 || type === 4) {
				const gray = sample(y, first);
				const alpha =
					type === 4 ? sample(y, first + 1) : clear && sixteen(y, first) === clear[0] ? 0 : 255;
				pixel = [gray, gray, gray, alpha];
			} else {
				const alpha =
					type === 6
						? sample(y, first + 3)
						: clear && [0, 1, 2].every((i) => sixteen(y, first + i) === clear[i])
							? 0
							: 255;
				pixel = [sample(y, first), sample(y, first + 1), sample(y, first + 2), alpha];
			}
			data.set(pixel, at);
		}
	}
	return { width, height, data };
}

/** A PNG of the image, without alpha when every pixel is opaque. Each row gets the filter that suits it. */
export function writePng(image: Image): Buffer {
	const { width, height, data } = image;
	const alpha = !isOpaque(image);
	const channels = alpha ? 4 : 3;
	const stride = width * channels;
	const pixels = Buffer.alloc(stride * height);
	for (let i = 0, o = 0; i < data.length; i += 4) {
		pixels[o++] = data[i] as number;
		pixels[o++] = data[i + 1] as number;
		pixels[o++] = data[i + 2] as number;
		if (alpha) pixels[o++] = data[i + 3] as number;
	}
	const rows = Buffer.alloc((stride + 1) * height);
	const candidate = Buffer.alloc(stride);
	for (let y = 0; y < height; y++) {
		const line = pixels.subarray(y * stride, (y + 1) * stride);
		const above = y ? pixels.subarray((y - 1) * stride, y * stride) : Buffer.alloc(stride);
		let best = Number.POSITIVE_INFINITY;
		for (let filter = 0; filter < 5; filter++) {
			let cost = 0;
			for (let x = 0; x < stride; x++) {
				const a = x >= channels ? (line[x - channels] as number) : 0;
				const b = above[x] as number;
				const c = x >= channels ? (above[x - channels] as number) : 0;
				let predicted = 0;
				if (filter === 1) predicted = a;
				else if (filter === 2) predicted = b;
				else if (filter === 3) predicted = (a + b) >> 1;
				else if (filter === 4) {
					const p = a + b - c;
					const pa = Math.abs(p - a);
					const pb = Math.abs(p - b);
					const pc = Math.abs(p - c);
					predicted = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
				}
				const value = ((line[x] as number) - predicted) & 0xff;
				candidate[x] = value;
				cost += value < 128 ? value : 256 - value;
			}
			if (cost < best) {
				best = cost;
				rows[y * (stride + 1)] = filter;
				candidate.copy(rows, y * (stride + 1) + 1);
			}
		}
	}
	const chunk = (type: string, body: Buffer) => {
		const content = Buffer.concat([Buffer.from(type, "latin1"), body]);
		const length = Buffer.alloc(4);
		length.writeUInt32BE(body.length);
		const crc = Buffer.alloc(4);
		crc.writeUInt32BE(zlib.crc32(content));
		return Buffer.concat([length, content, crc]);
	};
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header[8] = 8;
	header[9] = alpha ? 6 : 2;
	return Buffer.concat([
		SIGNATURE,
		chunk("IHDR", header),
		chunk("IDAT", zlib.deflateSync(rows, { level: 9 })),
		chunk("IEND", Buffer.alloc(0)),
	]);
}

export function isOpaque({ data }: Image): boolean {
	for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) return false;
	return true;
}

/**
 * The image at another size. Each new pixel is the average of the old ones it covers, weighted by
 * how much it covers them, with colors weighted by their alpha so that clear pixels add no fringe.
 */
export function resize(image: Image, width: number, height = width): Image {
	if (image.width === width && image.height === height) return image;
	const horizontal = resample(premultiply(image), image.width, image.height, width, true);
	return unpremultiply(resample(horizontal, width, image.height, height, false), width, height);
}

function premultiply({ data }: Image): Float64Array {
	const out = new Float64Array(data.length);
	for (let i = 0; i < data.length; i += 4) {
		const alpha = (data[i + 3] as number) / 255;
		out[i] = (data[i] as number) * alpha;
		out[i + 1] = (data[i + 1] as number) * alpha;
		out[i + 2] = (data[i + 2] as number) * alpha;
		out[i + 3] = data[i + 3] as number;
	}
	return out;
}

function unpremultiply(values: Float64Array, width: number, height: number): Image {
	const data = new Uint8Array(width * height * 4);
	for (let i = 0; i < values.length; i += 4) {
		const alpha = values[i + 3] as number;
		const scale = alpha > 0 ? 255 / alpha : 0;
		for (let c = 0; c < 3; c++) data[i + c] = clamp((values[i + c] as number) * scale);
		data[i + 3] = clamp(alpha);
	}
	return { width, height, data };
}

const clamp = (value: number) => Math.max(0, Math.min(255, Math.round(value)));

/** Scales one direction. Smaller: the area each pixel covers. Larger: between the two nearest. */
function resample(
	from: Float64Array,
	width: number,
	height: number,
	size: number,
	alongX: boolean,
): Float64Array {
	const length = alongX ? width : height;
	const out = new Float64Array((alongX ? size * height : width * size) * 4);
	const scale = length / size;
	// For each new position, the old ones it takes and their weights.
	const taps: { index: number[]; weight: number[] }[] = [];
	for (let i = 0; i < size; i++) {
		const index: number[] = [];
		const weight: number[] = [];
		if (scale >= 1) {
			const start = i * scale;
			const end = start + scale;
			for (let j = Math.floor(start); j < Math.min(length, Math.ceil(end)); j++) {
				const cover = Math.min(end, j + 1) - Math.max(start, j);
				if (cover > 0) {
					index.push(j);
					weight.push(cover / scale);
				}
			}
		} else {
			const center = Math.max(0, Math.min(length - 1, (i + 0.5) * scale - 0.5));
			const low = Math.floor(center);
			const high = Math.min(length - 1, low + 1);
			index.push(low, high);
			weight.push(1 - (center - low), center - low);
		}
		taps.push({ index, weight });
	}
	const outWidth = alongX ? size : width;
	const lines = alongX ? height : width;
	for (let line = 0; line < lines; line++) {
		for (let i = 0; i < size; i++) {
			const { index, weight } = taps[i] as { index: number[]; weight: number[] };
			const target = (alongX ? line * outWidth + i : i * outWidth + line) * 4;
			for (let k = 0; k < index.length; k++) {
				const j = index[k] as number;
				const w = weight[k] as number;
				const source = (alongX ? line * width + j : j * width + line) * 4;
				for (let c = 0; c < 4; c++)
					out[target + c] = (out[target + c] as number) + (from[source + c] as number) * w;
			}
		}
	}
	return out;
}

/** Draws `over` on `under`, scaled into the square at `x`, `y` of side `size`. */
export function draw(under: Image, over: Image, x: number, y: number, size: number): Image {
	const scaled = resize(over, size, size);
	const out = { ...under, data: new Uint8Array(under.data) };
	for (let row = 0; row < size; row++) {
		const ty = y + row;
		if (ty < 0 || ty >= under.height) continue;
		for (let column = 0; column < size; column++) {
			const tx = x + column;
			if (tx < 0 || tx >= under.width) continue;
			blend(out.data, (ty * under.width + tx) * 4, scaled.data, (row * size + column) * 4);
		}
	}
	return out;
}

/** Puts one pixel over another, as `source-over` does. */
function blend(to: Uint8Array, at: number, from: Uint8Array, source: number) {
	const alpha = (from[source + 3] as number) / 255;
	if (alpha === 0) return;
	const below = ((to[at + 3] as number) / 255) * (1 - alpha);
	const total = alpha + below;
	for (let c = 0; c < 3; c++) {
		to[at + c] = clamp(
			((from[source + c] as number) * alpha + (to[at + c] as number) * below) / total,
		);
	}
	to[at + 3] = clamp(total * 255);
}

/** The middle part of the image, `share` of its side. */
export function crop(image: Image, share: number): Image {
	const size = Math.round(image.width * share);
	const start = Math.round((image.width - size) / 2);
	const out = blank(size, size);
	for (let y = 0; y < size; y++) {
		const from = ((start + y) * image.width + start) * 4;
		out.data.set(image.data.subarray(from, from + size * 4), y * size * 4);
	}
	return out;
}

/**
 * Cuts the corners off in a rounded square, `radius` a share of the side. A radius of 0.5 makes a
 * circle. Edges are smooth, from four by four points in each pixel.
 */
export function round(image: Image, radius: number): Image {
	const { width } = image;
	const r = radius * width;
	const out = { ...image, data: new Uint8Array(image.data) };
	const inside = (px: number, py: number) => {
		const dx = Math.max(r - px, 0, px - (width - r));
		const dy = Math.max(r - py, 0, py - (width - r));
		return dx * dx + dy * dy <= r * r;
	};
	for (let y = 0; y < width; y++) {
		for (let x = 0; x < width; x++) {
			// Only the corners can be outside.
			if ((x >= r && x < width - r) || (y >= r && y < width - r)) continue;
			let count = 0;
			for (let i = 0; i < 4; i++)
				for (let j = 0; j < 4; j++) if (inside(x + (i + 0.5) / 4, y + (j + 0.5) / 4)) count++;
			const at = (y * width + x) * 4 + 3;
			out.data[at] = Math.round(((out.data[at] as number) * count) / 16);
		}
	}
	return out;
}

/** One color in the shape of the image's alpha, as Android's themed icons and iOS's templates want. */
export function silhouette(image: Image, color: Rgba = [255, 255, 255, 255]): Image {
	const data = new Uint8Array(image.data.length);
	for (let i = 0; i < data.length; i += 4) {
		data.set(color.slice(0, 3), i);
		data[i + 3] = image.data[i + 3] as number;
	}
	return { ...image, data };
}

/** The image in shades of gray, with its alpha, as iOS's tinted icons want. */
export function grayscale(image: Image): Image {
	const data = new Uint8Array(image.data);
	for (let i = 0; i < data.length; i += 4) {
		const gray = clamp(
			0.2126 * (data[i] as number) +
				0.7152 * (data[i + 1] as number) +
				0.0722 * (data[i + 2] as number),
		);
		data[i] = gray;
		data[i + 1] = gray;
		data[i + 2] = gray;
	}
	return { ...image, data };
}

/** A circle of `color` in the middle, `share` of the side across. Sveltynx's icon without a file. */
export function circle(size: number, share: number, color: Rgba): Image {
	const disc = round(blank(size, size, color), 0.5);
	return draw(
		blank(size, size),
		disc,
		Math.round((size * (1 - share)) / 2),
		Math.round((size * (1 - share)) / 2),
		Math.round(size * share),
	);
}
