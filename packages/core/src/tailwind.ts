/**
 * The variants `tv:` and `headset:` for Tailwind, as `tv:text-2xl`. They apply where the page has the
 * class `tv` or `headset`, which the app puts on it on such a device. Add it to `plugins` in
 * `tailwind.config.js`.
 */
export default function devices({
	addVariant,
}: {
	addVariant(name: string, selector: string): void;
}): void {
	addVariant("tv", ".tv &");
	addVariant("headset", ".headset &");
}
