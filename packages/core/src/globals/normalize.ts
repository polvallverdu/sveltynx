/**
 * `text.normalize("NFD")`, which takes letters apart: a search that ignores accents starts with it.
 * The tables for that are large and the phone has them, so `IntlModule.kt` and `IntlModule.swift` do
 * it. `packages/build` puts a call to `install` in front of each file that names one of the forms. For
 * all others `builtins.ts` has a `normalize` without a table.
 */
import { nativeModule } from "../module.js";

const native = nativeModule("Intl");

let isInstalled = false;
export function install(): void {
	if (isInstalled) return;
	isInstalled = true;
	// A browser has its own, and a desktop app keeps the one of `builtins.ts`.
	if (!native.isAvailable) return;
	Object.defineProperty(String.prototype, "normalize", {
		value(this: unknown, form: unknown = "NFC"): string {
			const text = String(this);
			if (!/^NFK?[CD]$/.test(String(form))) {
				throw new RangeError("The form is one of NFC, NFD, NFKC and NFKD");
			}
			// Plain letters stay as they are, and a long list has many texts to ask the phone about.
			if (!/[^\0-\x7f]/.test(text)) return text;
			return native.call("normalize", text, String(form));
		},
		configurable: true,
		writable: true,
	});
}
