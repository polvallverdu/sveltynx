/**
 * What an app would do now. An example is one page, so it only says it: see `Opened.svelte`. Code of
 * several pages in the playground has `go` and `back`, from `Screens.svelte`.
 */
export const opened = $state<{
	text: string;
	go?: (url: string, replace: boolean) => Promise<boolean>;
	back?: () => boolean;
}>({ text: "" });

/** In place of `goto`. */
export async function open(
	url: string | URL,
	{ replaceState = false }: { replaceState?: boolean } = {},
): Promise<void> {
	if (await opened.go?.(String(url), replaceState)) opened.text = "";
	else opened.text = `In an app this opens ${url}`;
}
