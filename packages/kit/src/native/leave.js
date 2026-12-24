import { history } from "./browser.js";
import { goto } from "./navigation.js";

/**
 * Goes back. The screen before this one keeps its scroll and what was typed. A link opened from
 * outside has none, so it goes to the address instead.
 */
export function leave(back) {
	if (history.length > 1) history.back();
	else if (back) void goto(back);
}
