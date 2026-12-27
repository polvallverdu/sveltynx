import type { Projection, Stereo } from "./types.js";

/** A 4×4 matrix, column-major as WebGL and WebXR take it. */
export type Matrix = Float32Array;

/** The part of the frame one eye sees, as scale and offset of u and v, with v going down. */
export function eyeRect(
	stereo: Stereo,
	eye: "left" | "right" | "none",
): [number, number, number, number] {
	const right = eye === "right";
	if (stereo === "side-by-side") return [0.5, 1, right ? 0.5 : 0, 0];
	if (stereo === "top-bottom") return [1, 0.5, 0, right ? 0.5 : 0];
	return [1, 1, 0, 0];
}

/** The aspect of one eye's picture, 16:9 while the size is unknown. */
export function eyeAspect(width: number, height: number, stereo: Stereo): number {
	const w = stereo === "side-by-side" ? width / 2 : width;
	const h = stereo === "top-bottom" ? height / 2 : height;
	return w > 0 && h > 0 ? w / h : 16 / 9;
}

export const modeOf = (projection: Projection): number =>
	projection === "flat" ? 0 : projection === "180" ? 1 : 2;

/** Where the user may look: up to straight up and down, and within the half of a 180° picture. */
export function limitLook(projection: Projection, yaw: number, pitch: number): [number, number] {
	if (projection === "flat") return [0, 0];
	const half = Math.PI / 2;
	const y = projection === "180" ? Math.max(-half, Math.min(half, yaw)) : yaw % (2 * Math.PI);
	return [y, Math.max(-half + 0.01, Math.min(half - 0.01, pitch))];
}

export function perspective(fovY: number, aspect: number, near = 0.1, far = 100): Matrix {
	const f = 1 / Math.tan(fovY / 2);
	const m = new Float32Array(16);
	m[0] = f / aspect;
	m[5] = f;
	m[10] = (far + near) / (near - far);
	m[11] = -1;
	m[14] = (2 * far * near) / (near - far);
	return m;
}

/** The view matrix of a user who turned left by `yaw` and looks up by `pitch`. */
export function lookMatrix(yaw: number, pitch: number): Matrix {
	const cy = Math.cos(yaw);
	const sy = Math.sin(yaw);
	const cp = Math.cos(pitch);
	const sp = Math.sin(pitch);
	// The inverse, that is the transpose, of turning by pitch around x and then by yaw around y.
	// biome-ignore format: a matrix
	return new Float32Array([
		cy, sy * sp, sy * cp, 0,
		0, cp, -sp, 0,
		-sy, cy * sp, cy * cp, 0,
		0, 0, 0, 1,
	]);
}

export function multiply(a: Matrix, b: Matrix): Matrix {
	const out = new Float32Array(16);
	for (let column = 0; column < 4; column++) {
		for (let row = 0; row < 4; row++) {
			let sum = 0;
			for (let k = 0; k < 4; k++) sum += (a[k * 4 + row] ?? 0) * (b[column * 4 + k] ?? 0);
			out[column * 4 + row] = sum;
		}
	}
	return out;
}

/** The view without where the head is: a picture around the user stays around the user. */
export function rotationOnly(view: Matrix): Matrix {
	const out = new Float32Array(view);
	out[12] = 0;
	out[13] = 0;
	out[14] = 0;
	return out;
}

export function invert(m: Matrix): Matrix {
	const a = Array.from(m);
	const inv = new Float32Array(16);
	const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = a as [
		number,
		number,
		number,
		number,
		number,
		number,
		number,
		number,
		number,
		number,
		number,
		number,
		number,
		number,
		number,
		number,
	];
	const b00 = a00 * a11 - a01 * a10;
	const b01 = a00 * a12 - a02 * a10;
	const b02 = a00 * a13 - a03 * a10;
	const b03 = a01 * a12 - a02 * a11;
	const b04 = a01 * a13 - a03 * a11;
	const b05 = a02 * a13 - a03 * a12;
	const b06 = a20 * a31 - a21 * a30;
	const b07 = a20 * a32 - a22 * a30;
	const b08 = a20 * a33 - a23 * a30;
	const b09 = a21 * a32 - a22 * a31;
	const b10 = a21 * a33 - a23 * a31;
	const b11 = a22 * a33 - a23 * a32;
	const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
	if (!det) return inv;
	const d = 1 / det;
	inv[0] = (a11 * b11 - a12 * b10 + a13 * b09) * d;
	inv[1] = (a02 * b10 - a01 * b11 - a03 * b09) * d;
	inv[2] = (a31 * b05 - a32 * b04 + a33 * b03) * d;
	inv[3] = (a22 * b04 - a21 * b05 - a23 * b03) * d;
	inv[4] = (a12 * b08 - a10 * b11 - a13 * b07) * d;
	inv[5] = (a00 * b11 - a02 * b08 + a03 * b07) * d;
	inv[6] = (a32 * b02 - a30 * b05 - a33 * b01) * d;
	inv[7] = (a20 * b05 - a22 * b02 + a23 * b01) * d;
	inv[8] = (a10 * b10 - a11 * b08 + a13 * b06) * d;
	inv[9] = (a01 * b08 - a00 * b10 - a03 * b06) * d;
	inv[10] = (a30 * b04 - a31 * b02 + a33 * b00) * d;
	inv[11] = (a21 * b02 - a20 * b04 - a23 * b00) * d;
	inv[12] = (a11 * b07 - a10 * b09 - a12 * b06) * d;
	inv[13] = (a00 * b09 - a01 * b07 + a02 * b06) * d;
	inv[14] = (a31 * b01 - a30 * b03 - a32 * b00) * d;
	inv[15] = (a20 * b03 - a21 * b01 + a22 * b00) * d;
	return inv;
}

/**
 * Where a ray from the user meets the picture, as u and v from 0 to 1 with v going down, or null where
 * there is none. The shader does the same; this one is for the tests.
 */
export function uvOf(
	ray: [number, number, number],
	projection: Projection,
	screen = { width: 3, height: 3 / (16 / 9), distance: 3.5 },
): [number, number] | null {
	const [x, y, z] = ray;
	if (projection === "flat") {
		if (z >= 0) return null;
		const t = -screen.distance / z;
		const u = (x * t) / screen.width + 0.5;
		const v = 0.5 - (y * t) / screen.height;
		return u < 0 || u > 1 || v < 0 || v > 1 ? null : [u, v];
	}
	const length = Math.hypot(x, y, z);
	const lon = Math.atan2(x, -z);
	const lat = Math.asin(y / length);
	const u = 0.5 + lon / (projection === "180" ? Math.PI : 2 * Math.PI);
	const v = 0.5 - lat / Math.PI;
	return u < 0 || u > 1 ? null : [u, v];
}
