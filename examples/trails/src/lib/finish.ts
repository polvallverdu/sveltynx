import { alert, confirm } from "@sveltynx/dialogs";
import { goto, invalidate } from "$app/navigation";
import { HIKES } from "./db.ts";
import { inWords, liveDistance, time } from "./format.ts";
import { recorder } from "./recorder.svelte.ts";
import { voice } from "./voice.svelte.ts";

/** Puts the hike in the journal and opens its page. */
export async function finish(): Promise<void> {
	await voice.stop();
	// Nothing to look at later.
	if (recorder.meters < 20) {
		const sure = await confirm(
			"Throw this one away?",
			"You have hardly moved, so there is nothing to keep.",
			{ ok: "Throw away", destructive: true },
		);
		if (sure) await recorder.discard();
		return;
	}
	const hike = await recorder.finish();
	await goto(hike ? `/hikes/${hike.id}` : "/", { replace: true });
	await invalidate(HIKES);
}

/** After a crash or an empty battery. Closing the question leaves the hike paused. */
export async function offerToGoOn(): Promise<void> {
	const far = inWords(liveDistance(recorder.meters));
	const choice = await alert(
		"Your hike is still here",
		`Trails stopped recording at ${time(recorder.lostAt ?? 0)}, after ${far}.`,
		[{ text: "Finish" }, { text: "Continue" }],
	);
	if (choice === 0) return finish();
	if (choice === null) return;
	await goto("/record");
	await recorder.resume();
}
