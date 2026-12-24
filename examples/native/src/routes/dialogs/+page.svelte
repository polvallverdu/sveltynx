<script lang="ts">
	import * as Dialogs from '@sveltynx/dialogs';
	import * as Updates from '@sveltynx/updates';
	import { theme } from 'sveltynx/device';
	import { Button, Text, View } from '@sveltynx/kit/components';
	import DatePicker from '#lib/components/ui/DatePicker.svelte';
	import Menu from '#lib/components/ui/Menu.svelte';
	import Checks from '#lib/Checks.svelte';
	import { equal, fails } from '#lib/checks.ts';

	const { fromLocalText, toLocalText } = Dialogs;
	const wait = (time: number) => new Promise<void>((done) => setTimeout(done, time));

	let last = $state('');
	/** Shows what a dialog answered. */
	async function tell(name: string, answer: Promise<unknown>) {
		const value = await answer.catch((error) => `failed: ${error}`);
		last = `${name}: ${value instanceof Date ? `${toLocalText(value)} (${value.toISOString()})` : JSON.stringify(value)}`;
		console.info(`CHECK NOTE ${last}`);
	}

	const pencil = 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z';
	const trash = ['M3 6h18', 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6', 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2'];

	const things: Record<string, (event: Event) => Promise<unknown>> = {
		'one button': () => Dialogs.alert('Saved', 'Your note is on the server.'),
		'three buttons': () =>
			Dialogs.alert('Save the changes?', 'You changed this note.', [
				{ text: 'Cancel', style: 'cancel' },
				{ text: 'Discard', style: 'destructive' },
				{ text: 'Save' }
			]),
		'no way out': () => Dialogs.alert('Which one?', undefined, [{ text: 'Left' }, { text: 'Right' }]),
		confirm: () => Dialogs.confirm('Delete the note?', 'It cannot come back.', { ok: 'Delete', destructive: true }),
		'action sheet': (event) =>
			Dialogs.showActionSheet(
				[{ text: 'Share' }, { text: 'Copy' }, { text: 'Delete', style: 'destructive' }, { style: 'cancel' }],
				{ title: 'Note', message: 'Shopping for the weekend', at: event }
			),
		menu: (event) =>
			Dialogs.showMenu(event, [
				{ text: 'Rename', icon: pencil },
				{ text: 'Pinned', checked: true },
				{ text: 'Muted', checked: false },
				{ text: 'Move', disabled: true, icon: pencil },
				{ text: 'Delete', icon: trash, style: 'destructive' }
			]),
		day: () => Dialogs.pickDate({ value: new Date(2026, 11, 31) }),
		'day within limits': () =>
			Dialogs.pickDate({
				value: new Date(2026, 11, 17),
				minimumDate: new Date(2026, 11, 10, 18),
				maximumDate: new Date(2026, 11, 20, 1),
				title: 'Day of the party'
			}),
		'time, 24 hours': () => Dialogs.pickTime({ value: new Date(2026, 2, 29, 23, 55), is24Hour: true }),
		'time, 12 hours': () => Dialogs.pickTime({ value: new Date(2026, 2, 29, 0, 5), is24Hour: false }),
		'day and time': () => Dialogs.pickDateTime({ value: new Date(2026, 9, 25, 2, 30), is24Hour: true })
	};

	let born = $state<Date>();
	let alarm = $state<Date | null>(new Date(2026, 11, 17, 7, 30));
	let chosen = $state('nothing');

	/** Opens something, and closes it again from here. */
	const closes = async (answer: Promise<unknown>) => {
		await wait(400);
		Dialogs.dismiss();
		return answer;
	};
	const start = async () => {
		equal(await closes(Dialogs.alert('Closes by itself')), null);
		equal(await closes(Dialogs.confirm('Closes by itself')), false);
		equal(await closes(Dialogs.showActionSheet([{ text: 'Closes by itself' }])), null);
		equal(await closes(Dialogs.pickDate()), null);
		equal(await closes(Dialogs.pickTime()), null);
		equal(await closes(Dialogs.pickDateTime()), null);
	};
	const checks = {
		'dismiss answers null': start,
		'two at once both answer': async () => {
			const both = Promise.all([Dialogs.alert('One'), Dialogs.alert('Two')]);
			equal(await closes(both), [null, null]);
		},
		'says what is wrong': async () => {
			await fails(() => Dialogs.alert('Four', undefined, [{}, {}, {}, {}]), /one to three/);
			await fails(() => Dialogs.pickDate({ value: new Date(Number.NaN) }), /invalid Date/);
			await fails(
				() => Dialogs.pickDate({ minimumDate: new Date(2026, 1, 2), maximumDate: new Date(2026, 1, 1) }),
				/is after/
			);
		},
		'days and times keep what the clock shows': () => {
			for (const text of ['2026-12-17T23:59', '2026-12-18T00:00', '2024-02-29T12:00', '1969-12-31T23:30', '0026-01-01T00:00'])
				equal(toLocalText(fromLocalText(text) as Date), text);
			equal(toLocalText(fromLocalText('2026-03-29') as Date, 'date'), '2026-03-29');
			equal(toLocalText(fromLocalText('00:05', new Date(2026, 2, 29, 23)) as Date), '2026-03-29T00:05');
			equal([fromLocalText('2026-02-30'), fromLocalText('24:00'), fromLocalText(''), fromLocalText('now')], [null, null, null, null]);
		},
		'the engine knows the time zone': () => {
			const offsets = [new Date(2026, 0, 1), new Date(2026, 6, 1)].map((date) => date.getTimezoneOffset());
			const skipped = fromLocalText('2026-03-29T02:30') as Date;
			const twice = fromLocalText('2026-10-25T02:30') as Date;
			console.info(`CHECK NOTE offsets ${offsets}, 29 March 02:30 is ${toLocalText(skipped)} ${skipped.toISOString()}, 25 October 02:30 is ${twice.toISOString()}`);
		}
	};
</script>

<Checks title="dialogs" {checks}>
	<Text class="text-foreground">{last || 'No answer yet'}</Text>
	<Button variant="secondary" ontap={() => (theme.choice = theme.current === 'dark' ? 'light' : 'dark')}>
		{theme.current === 'dark' ? 'Light' : 'Dark'}
	</Button>
	{#each Object.entries(things) as [name, open] (name)}
		<Button variant="outline" ontap={(event) => tell(name, open(event))}>{name}</Button>
	{/each}
	<!-- The page goes while a dialog is open: the new page must not find it still there. -->
	<Button variant="outline" ontap={() => { Dialogs.alert('Goes with the page'); setTimeout(Updates.reloadAsync, 1500); }}>
		Alert, then start again
	</Button>
	<DatePicker label="Born" bind:value={born} maximumDate={new Date()} onchange={(date) => tell('Born', Promise.resolve(date))} />
	<DatePicker label="Alarm" mode="time" bind:value={alarm} format={(date) => `at ${toLocalText(date, 'time')}`} />
	<DatePicker label="Meeting" mode="datetime" placeholder="No day yet" />
	<DatePicker label="Not now" disabled />
	<View class="flex flex-row items-center justify-between">
		<Text class="text-foreground">Chosen: {chosen}</Text>
		<Menu
			items={[
				{ text: 'First', onselect: () => (chosen = 'first') },
				{ text: 'Second', onselect: () => (chosen = 'second') }
			]}
		>
			Menu
		</Menu>
	</View>
</Checks>
