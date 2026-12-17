/** What a browser's `<input type="range">` does with its limits, for the phone's slider. */
export interface Range {
	min: number;
	max: number;
	step: number;
}

/** How many steps there are. The last one can end before `max`, if `step` does not fit. */
export function stepsIn({ min, max, step }: Range): number {
	if (!(step > 0))
		throw new RangeError(`The step of a slider has to be more than 0, and is ${step}`);
	// 0.3 / 0.1 is a little less than 3.
	return Math.max(0, Math.floor((max - min) / step + 1e-9));
}

/** The step nearest to a value. */
export function stepOf(value: number, range: Range): number {
	const step = Math.round((value - range.min) / range.step);
	return Math.min(Math.max(step || 0, 0), stepsIn(range));
}

const decimals = (number: number) => {
	const [digits = "", power = "0"] = String(number).split("e");
	return Math.max(0, (digits.split(".")[1]?.length ?? 0) - Number(power));
};

/** The value at a step, without what computers add to it: 0.1 + 2 * 0.1 is 0.3. */
export function valueAt(step: number, range: Range): number {
	const value = range.min + step * range.step;
	return Number(value.toFixed(Math.min(100, Math.max(decimals(range.min), decimals(range.step)))));
}
