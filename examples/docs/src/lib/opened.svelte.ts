/** What an app would do now. An example is one page, so it only says it: see `Opened.svelte`. */
export const opened = $state({ text: "" });

/** In place of `goto`. */
export async function open(url: string | URL): Promise<void> {
	opened.text = `In an app this opens ${url}`;
}
