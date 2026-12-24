import { goto } from "$app/navigation";

/** Goes back, or to the address when a link from outside opened the page. */
export function leave(back) {
	if (history.length > 1) history.back();
	else if (back) void goto(back);
}
