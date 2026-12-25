import { flushSync } from "svelte";
import { nativeModule } from "sveltynx/module";
import { flush } from "sveltynx/renderer";

/** The stack of screens looks for the names itself. */
export function pageTransitions() {}

const transitions = nativeModule("Transitions");

export function startViewTransition(update) {
	if (!transitions.isAvailable) return void update();
	transitions.call("keep");
	try {
		flushSync(() => void update());
		flush();
	} finally {
		transitions.call("move");
	}
}
