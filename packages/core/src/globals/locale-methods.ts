/**
 * The methods of values that use `Intl`, such as `price.toLocaleString("de-DE")`. The engine has
 * some of these names, and they ignore the language. `packages/build` puts a call to `install` in
 * front of each file that uses one of them.
 */
import { Intl as intl } from "./intl.js";

type Options = Record<string, unknown> | undefined;
type Formatter = { format(value: unknown): string };
type Make<Made> = new (locales: unknown, options: unknown) => Made;
const { NumberFormat, DateTimeFormat, Collator } = intl as unknown as {
	NumberFormat: Make<Formatter>;
	DateTimeFormat: Make<Formatter>;
	Collator: Make<{ compare(a: string, b: string): number }>;
};

const DATE = ["weekday", "year", "month", "day"];
const TIME = ["dayPeriod", "hour", "minute", "second", "fractionalSecondDigits"];
const DATE_DEFAULTS = { year: "numeric", month: "numeric", day: "numeric" };
const TIME_DEFAULTS = { hour: "numeric", minute: "numeric", second: "numeric" };

/** A date's method shows its own part of the date, unless the options ask for some of it. */
function dateMethod(asked: string[], defaults: object, refused?: string) {
	return function (this: Date, locales: unknown, options: Options): string {
		if (Number.isNaN(this.getTime())) return "Invalid Date";
		if (options === null) throw new TypeError("The options are null");
		if (refused && options?.[refused] !== undefined) {
			throw new TypeError(`${refused} does not go with this method`);
		}
		const isAsked = [...asked, "dateStyle", "timeStyle"].some(
			(name) => options?.[name] !== undefined,
		);
		return new DateTimeFormat(locales, isAsked ? options : { ...options, ...defaults }).format(
			this,
		);
	};
}

function numberMethod(this: unknown, locales: unknown, options: Options): string {
	return new NumberFormat(locales, options).format((this as number).valueOf());
}

const METHODS: [prototype: object | undefined, methods: Record<string, unknown>][] = [
	[Number.prototype, { toLocaleString: numberMethod }],
	[typeof BigInt === "undefined" ? undefined : BigInt.prototype, { toLocaleString: numberMethod }],
	[
		Date.prototype,
		{
			toLocaleString: dateMethod([...DATE, ...TIME], { ...DATE_DEFAULTS, ...TIME_DEFAULTS }),
			toLocaleDateString: dateMethod(DATE, DATE_DEFAULTS, "timeStyle"),
			toLocaleTimeString: dateMethod(TIME, TIME_DEFAULTS, "dateStyle"),
		},
	],
	[
		String.prototype,
		{
			localeCompare(this: string, other: unknown, locales: unknown, options: Options): number {
				return new Collator(locales, options).compare(String(this), String(other));
			},
		},
	],
	[
		Array.prototype,
		{
			toLocaleString(this: unknown[], locales: unknown, options: Options): string {
				return this.map(
					(item) =>
						(item as { toLocaleString(...args: unknown[]): string } | null)?.toLocaleString(
							locales,
							options,
						) ?? "",
				).join(",");
			},
		},
	],
];

let isInstalled = false;
export function install(): void {
	if (isInstalled) return;
	isInstalled = true;
	for (const [prototype, methods] of METHODS) {
		for (const [name, value] of Object.entries(prototype ? methods : {})) {
			Object.defineProperty(prototype, name, { value, configurable: true, writable: true });
		}
	}
}
