/** What the phone runs while the app is closed. It shares the database with the screens, and no variables. */
import type { LocationObject } from "@sveltynx/location";
import { defineTask } from "@sveltynx/task-manager";
import { showProgress } from "#lib/progress.ts";
import { addPlaces } from "#lib/recording.ts";
import { placesOf, RECORD } from "#lib/sources.ts";

defineTask<{ locations: LocationObject[] }>(RECORD, async ({ data }) => {
	await addPlaces(placesOf(data?.locations ?? []));
	await showProgress();
});
