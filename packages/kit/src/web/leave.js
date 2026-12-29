import { goto } from "$app/navigation";

/** Goes back, or to the address when a link from outside opened the page. */
export function leave(back) {
	// `history.length` also counts the site that the user came from, and the pages that are ahead. An
	// older browser has nothing better.
	if (window.navigation?.canGoBack ?? history.length > 1) history.back();
	else if (back) void goto(back);
}
