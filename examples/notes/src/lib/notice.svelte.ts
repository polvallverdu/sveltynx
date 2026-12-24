interface Notice {
	text: string;
	/** What takes it back. */
	undo?: () => void;
}

let current = $state.raw<Notice>();
let timer: ReturnType<typeof setTimeout> | undefined;

/** The notice that `Notice.svelte` shows. Only the app calls `say`, so the server never has one. */
export const notice = {
	get current() {
		return current;
	},
	close() {
		clearTimeout(timer);
		current = undefined;
	},
};

/** Shows one line at the bottom for a while, with a way to undo what it says. */
export function say(text: string, undo?: () => void): void {
	clearTimeout(timer);
	current = { text, undo };
	timer = setTimeout(notice.close, undo ? 6_000 : 4_000);
}
