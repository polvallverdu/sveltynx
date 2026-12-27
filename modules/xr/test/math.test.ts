import { describe, expect, test } from "bun:test";
import {
	eyeAspect,
	eyeRect,
	invert,
	limitLook,
	lookMatrix,
	multiply,
	perspective,
	uvOf,
} from "../src/math.js";

const close = (actual: number[] | null, expected: number[]) => {
	expect(actual).not.toBeNull();
	for (const [i, value] of expected.entries()) expect(actual?.[i]).toBeCloseTo(value, 4);
};

/** The ray through the middle of the screen, as the shader finds it. */
function centerRay(yaw: number, pitch: number): [number, number, number] {
	const unproject = invert(multiply(perspective(Math.PI / 2, 1), lookMatrix(yaw, pitch)));
	const x = (unproject[8] ?? 0) + (unproject[12] ?? 0);
	const y = (unproject[9] ?? 0) + (unproject[13] ?? 0);
	const z = (unproject[10] ?? 0) + (unproject[14] ?? 0);
	const w = (unproject[11] ?? 0) + (unproject[15] ?? 0);
	return [x / w, y / w, z / w];
}

describe("where the user looks", () => {
	test("ahead is the middle of the picture", () => {
		close(uvOf(centerRay(0, 0), "360"), [0.5, 0.5]);
		close(uvOf(centerRay(0, 0), "180"), [0.5, 0.5]);
		close(uvOf(centerRay(0, 0), "flat"), [0.5, 0.5]);
	});

	test("turning left goes to the left of the picture", () => {
		close(uvOf(centerRay(Math.PI / 2, 0), "360"), [0.25, 0.5]);
		close(uvOf(centerRay(Math.PI / 2, 0), "180"), [0, 0.5]);
		close(uvOf(centerRay(-Math.PI / 2, 0), "360"), [0.75, 0.5]);
	});

	test("looking up goes to the top", () => {
		close(uvOf(centerRay(0, Math.PI / 4), "360"), [0.5, 0.25]);
	});

	test("behind is nothing in 180 and the seam in 360", () => {
		expect(uvOf([0, 0, 1], "180")).toBeNull();
		expect(uvOf([0, 0, 1], "flat")).toBeNull();
		close(uvOf([0, 0, 1], "360"), [1, 0.5]);
	});

	test("the look stays within the picture", () => {
		expect(limitLook("180", 3, 0)[0]).toBeCloseTo(Math.PI / 2);
		expect(limitLook("360", 0, 3)[1]).toBeLessThan(Math.PI / 2);
		expect(limitLook("flat", 1, 1)).toEqual([0, 0]);
	});
});

describe("stereo", () => {
	test("each eye has its half", () => {
		expect(eyeRect("mono", "left")).toEqual([1, 1, 0, 0]);
		expect(eyeRect("side-by-side", "left")).toEqual([0.5, 1, 0, 0]);
		expect(eyeRect("side-by-side", "right")).toEqual([0.5, 1, 0.5, 0]);
		expect(eyeRect("top-bottom", "right")).toEqual([1, 0.5, 0, 0.5]);
		// Without WebXR the left eye is shown.
		expect(eyeRect("top-bottom", "none")).toEqual([1, 0.5, 0, 0]);
	});

	test("the aspect is one eye's", () => {
		expect(eyeAspect(3840, 1080, "side-by-side")).toBeCloseTo(16 / 9);
		expect(eyeAspect(1920, 2160, "top-bottom")).toBeCloseTo(16 / 9);
		expect(eyeAspect(0, 0, "mono")).toBeCloseTo(16 / 9);
	});
});
