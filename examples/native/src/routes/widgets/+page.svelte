<script lang="ts">
	import { page } from '$app/state';
	import * as Widgets from '@sveltynx/widgets';
	import { device } from 'sveltynx/device';
	import { nativeModule } from 'sveltynx/module';
	import Checks from '#lib/Checks.svelte';
	import { Button, Text } from '@sveltynx/kit/components';
	import { equal, fails, later, reportCheck, waitFor } from '#lib/checks.ts';
	import { delivery, orders, rest, type OrderProps } from '#lib/widgets.ts';

	const from = page.url.searchParams.get('from');
	if (from === 'widget') reportCheck(`CHECK NOTE opened from the widget, version ${page.url.searchParams.get('version')}`);

	let version = $state(1);
	const props = (status: string, progress: number): OrderProps => ({
		title: 'Pizza Margherita',
		status,
		progress,
		done: progress >= 1,
		eta: Date.now() + 15 * 60_000,
		items: [
			{ name: 'Margherita', count: 1 },
			{ name: 'Lemonade', count: 2 }
		],
		version
	});

	async function update() {
		version++;
		const statuses = ['Baking', 'On the way', 'At the door', 'Delivered'];
		const step = (version - 1) % statuses.length;
		await orders.updateSnapshot(props(statuses[step] ?? '', (step + 1) / statuses.length));
		reportCheck(`CHECK NOTE widget version ${version}`);
	}
	let pinned = $state('');
	async function pin() {
		pinned = String(await orders.requestPinAsync());
		reportCheck(`CHECK NOTE pin asked ${pinned}`);
	}
	let placed = $state('');
	async function count() {
		const found = await orders.getInstancesAsync();
		placed = found.map((one) => one.family).join(', ') || 'none';
		reportCheck(`CHECK NOTE widgets placed: ${placed}`);
	}
	let live: Widgets.LiveActivity<{ status: string; progress: number; eta: number }> | undefined;
	async function startLive() {
		live = await delivery.start({ status: 'Baking', progress: 0.2, eta: Date.now() + 15 * 60_000 }, 'sveltynx-modules://widgets?from=activity');
		reportCheck(`CHECK NOTE live activity ${live.id}`);
	}
	async function stepLive() {
		await live?.update({ status: 'On the way', progress: 0.7, eta: Date.now() + 5 * 60_000 });
	}
	async function endLive() {
		await live?.end('immediate');
		live = undefined;
	}

	/** What the phone shows for an activity, which only the Android module tells. */
	const shownState = (id: string) =>
		nativeModule('Widgets').call<{ shown: boolean; promoted: boolean | null; canPromote: boolean }>('activityState', id);

	const checks = {
		'is available': () => equal(Widgets.isAvailable, device.platform !== 'web'),
		'has a shared folder': () => equal(Widgets.sharedDirectory.startsWith('file://'), device.platform !== 'web'),
		'keeps a snapshot': async () => {
			await orders.updateSnapshot(props('Baking', 0.25));
			const timeline = await orders.getTimeline();
			equal(timeline.length, 1);
			equal(timeline[0]?.props.status, 'Baking');
			equal(timeline[0]?.props.items.length, 2);
		},
		'keeps a timeline in order': async () => {
			const now = Date.now();
			await orders.updateTimeline([
				{ date: new Date(now + 120_000), props: props('At the door', 1) },
				{ date: new Date(now), props: props('On the way', 0.75) }
			]);
			const timeline = await orders.getTimeline();
			equal(timeline.map((entry) => entry.props.status), ['On the way', 'At the door']);
			equal(timeline[0]?.date.getTime(), now);
		},
		'a timeline needs an entry': () => fails(() => orders.updateTimeline([]), /at least one/),
		'reloads': async () => {
			await orders.reload();
			await Widgets.reloadAllWidgets();
		},
		'lists the widgets that are placed': async () => {
			const found = await orders.getInstancesAsync();
			reportCheck(`CHECK NOTE widgets placed: ${found.map((one) => one.family).join(', ') || 'none'}`);
		},
		'starts, updates and ends a Live Activity': async () => {
			if (device.platform === 'web') return;
			if (!Widgets.areActivitiesEnabled()) {
				reportCheck('CHECK NOTE Live Activities are off for the app');
				return;
			}
			const one = await delivery.start({ status: 'Checking', progress: 0.1, eta: Date.now() + 60_000 });
			equal(delivery.getInstances().some((other) => other.id === one.id), true);
			if (device.platform === 'android') {
				const shown = shownState(one.id);
				equal(shown.shown, true);
				reportCheck(`CHECK NOTE promoted ${shown.promoted}, can promote ${shown.canPromote}`);
			}
			await one.update({ status: 'Checked', progress: 0.9, eta: Date.now() + 30_000 });
			if (device.platform === 'android') equal(await one.getPushToken(), null);
			await one.end('immediate');
			equal(delivery.getInstances().some((other) => other.id === one.id), false);
		},
		'a Live Activity ends by itself on Android': async () => {
			if (device.platform !== 'android' || !Widgets.areActivitiesEnabled()) return;
			/** Its props, with an end so many milliseconds from now, or none. */
			const until = (next: string, left?: number) => {
				const endsAt = Date.now() + (left ?? 60_000);
				return { next, endsAt, dismissAt: left === undefined ? undefined : endsAt };
			};
			const isShown = (id: string) => shownState(id).shown;
			const gone = await rest.start(until('Goes in 3 s', 3000));
			const moved = await rest.start(until('Moved', 3000));
			const kept = await rest.start(until('Kept', 3000));
			equal([gone, moved, kept].map(({ id }) => isShown(id)), [true, true, true]);
			await moved.update(until('Goes in 8 s', 8000));
			await kept.update(until('Stays'));
			await waitFor('its end', () => !isShown(gone.id), 6000);
			await later(1500);
			equal([isShown(moved.id), isShown(kept.id)], [true, true]);
			await waitFor('the later end', () => !isShown(moved.id), 8000);
			// A date that has passed ends it, and one that starts with such a date never shows.
			await kept.update(until('Late', -1000));
			await waitFor('the end of a late one', () => !isShown(kept.id));
			const late = await rest.start(until('Too late', -1000));
			equal(isShown(late.id), false);
			equal(rest.getInstances().some(({ id }) => [gone, moved, kept, late].some((other) => other.id === id)), false);
		}
	};
</script>

<Checks title="widgets" {checks}>
	{#if from}<Text class="text-foreground">Opened from the {from}</Text>{/if}
	<Button variant="outline" ontap={update}>Update the widget</Button>
	{#if device.platform === 'android'}<Button variant="outline" ontap={pin}>Add it to the home screen {pinned}</Button>{/if}
	<Button variant="outline" ontap={count}>Count placed widgets {placed}</Button>
	<Button variant="outline" ontap={startLive}>Start a Live Activity</Button>
	<Button variant="outline" ontap={stepLive}>Update it</Button>
	<Button variant="outline" ontap={endLive}>End it</Button>
</Checks>
