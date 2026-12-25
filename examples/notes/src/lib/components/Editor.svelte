<!--
A page of the notebook. What is about a line stands in the margin: the box to tick, and next to the title
whether the note is saved. Every key goes to the outbox, so there is nothing to save by hand.
-->
<script lang="ts">
	import { showActionSheet, showMenu } from '@sveltynx/dialogs';
	import { ImpactFeedbackStyle, impactAsync } from '@sveltynx/haptics';
	import { launchCameraAsync, launchImageLibraryAsync, requestCameraPermissionsAsync } from '@sveltynx/image-picker';
	import { Share } from '@sveltynx/sharing';
	import { Button, Checkbox, Header, Icon, Image, ScrollView, Text, View } from '@sveltynx/kit/components';
	import { type Snippet, untrack } from 'svelte';
	import { device } from 'sveltynx/device';
	import { goto } from '$app/navigation';
	import { getApp, reasonOf } from '#lib/app.svelte.ts';
	import { fullTime } from '#lib/dates.ts';
	import * as icons from '#lib/icons.ts';
	import { LONGEST_TEXT, LONGEST_TITLE, type Note, type Place } from '#lib/note.ts';
	import { addPicture, getLabels } from '#lib/notes.remote.ts';
	import { say } from '#lib/notice.svelte.ts';
	import { toFile } from '#lib/files.ts';
	import { type Block, parse, plain, write } from '#lib/text.ts';
	import Marked from './Marked.svelte';
	import PlainEditor from './PlainEditor.svelte';

	let { note, isFresh = false }: { note: Note; isFresh?: boolean } = $props();
	const { outbox, view } = getApp();

	type Line = Block & { key: number };
	let lastKey = 0;
	const withKey = (block: Block): Line => ({ ...block, key: ++lastKey });
	/** Something to write in is always at the end. */
	function open(body: string): Line[] {
		const lines = parse(body).map(withKey);
		if (lines.at(-1)?.kind !== 'text') lines.push(withKey({ kind: 'text', text: '' }));
		return lines;
	}

	const id = $derived(note.id);
	let title = $state(untrack(() => note.title));
	let body = untrack(() => note.body);
	let lines = $state(open(untrack(() => body)));
	/** The lines after these were added here, and come in softly. */
	let lastOpened = $state(untrack(() => lines.at(-1)?.key ?? 0));
	/** The line where the cursor is, or was. */
	let at = $state<number>();
	/** A line that was just made gets the cursor. */
	let fresh = $state<number>();
	let isAdding = $state(false);

	// Another device wrote in it, and nothing was written here since.
	$effect(() => {
		const next = note;
		untrack(() => {
			if (next.title !== title) title = next.title;
			if (next.body === body) return;
			body = next.body;
			lines = open(body);
			lastOpened = lastKey;
		});
	});

	/** The empty line at the end is only on the screen. */
	function text(): string {
		const last = lines.at(-1);
		const isExtra = lines.length > 1 && last?.kind === 'text' && !last.text;
		return write(isExtra ? lines.slice(0, -1) : lines);
	}
	function keep() {
		body = text();
		outbox?.change(note, { title, body });
	}

	const labels = $derived(getLabels());
	const own = $derived((labels.current ?? []).filter((label) => note.labels.includes(label.id)));
	const status = $derived(outbox?.state(id) ?? 'saved');
	const said = $derived(
		{
			saved: note.version ? 'Saved' : 'New note',
			saving: 'Saving…',
			waiting: 'On this device, not sent yet',
			refused: outbox?.refusal(id) ?? 'Not saved'
		}[status]
	);

	// Lines

	function insert(after: number, ...blocks: Block[]) {
		const added = blocks.map(withKey);
		lines.splice(after + 1, 0, ...added);
		if (lines.at(-1)?.kind !== 'text') lines.push(withKey({ kind: 'text', text: '' }));
		return added;
	}

	/**
	 * Enter in a line of a checklist makes the next one, with what was after the cursor, and in an empty
	 * line it ends the list. Several lines that are pasted become as many things to do.
	 */
	function split(index: number) {
		const line = lines[index];
		if (line?.kind !== 'check' || !line.text.includes('\n')) return keep();
		const [first = '', ...others] = line.text.split('\n');
		line.text = first;
		if (first || others.some(Boolean)) {
			const added = insert(index, ...others.map((text): Block => ({ kind: 'check', text, done: false })));
			fresh = added.at(-1)?.key;
		} else {
			lines[index] = { kind: 'text', text: '', key: line.key };
			fresh = line.key;
		}
		keep();
	}

	function remove(index: number) {
		const [gone] = lines.splice(index, 1);
		if (!gone) return;
		const before = lines[index - 1];
		if (before?.kind === 'check') fresh = before.key;
		keep();
		if (gone.kind === 'picture') {
			say('The picture is out of the note', () => {
				lines.splice(index, 0, gone);
				keep();
			});
		}
	}

	function addCheck() {
		const current = lines.findIndex((line) => line.key === at);
		const index = current >= 0 ? current : lines.length - 1;
		const line = lines[index];
		if (line?.kind === 'text' && !line.text) {
			lines[index] = { kind: 'check', text: '', done: false, key: line.key };
			if (lines.at(-1)?.kind !== 'text') lines.push(withKey({ kind: 'text', text: '' }));
			fresh = line.key;
		} else fresh = insert(index, { kind: 'check', text: '', done: false })[0]?.key;
		keep();
	}

	/** Puts the cursor in a line that was just made. */
	const focus = (key: number) => (field: { focus(): void }) => {
		if (untrack(() => fresh) !== key) return;
		fresh = undefined;
		// A browser does it at once, so no key falls in between. The phone makes the field a moment later.
		if (device.platform === 'web') field.focus();
		else setTimeout(() => field.focus());
	};

	function keydown(event: KeyboardEvent, index: number) {
		const line = lines[index];
		if (event.key === 'Backspace' && line?.kind === 'check' && !line.text) {
			event.preventDefault();
			remove(index);
		}
	}

	// Pictures

	async function addPhoto() {
		const options = { quality: 0.8 };
		let result: Awaited<ReturnType<typeof launchImageLibraryAsync>>;
		if (device.platform === 'web') result = await launchImageLibraryAsync(options);
		else {
			const choice = await showActionSheet([{ text: 'Take a photo' }, { text: 'Choose a photo' }, { text: 'Cancel', style: 'cancel' }]);
			if (choice === null) return;
			if (choice === 0 && !(await requestCameraPermissionsAsync()).granted) {
				say('The app may not use the camera. The phone’s settings can change that');
				return;
			}
			result = await (choice === 0 ? launchCameraAsync(options) : launchImageLibraryAsync(options));
		}
		const [asset] = result.assets ?? [];
		if (!asset) return;
		isAdding = true;
		try {
			const picture = await addPicture(toFile(asset));
			const current = lines.findIndex((line) => line.key === at);
			insert(current >= 0 ? current : lines.length - 1, { kind: 'picture', ...picture });
			keep();
		} catch (error) {
			const { status, message } = reasonOf(error);
			say(status ? message : 'A photo needs a connection. Try it again later');
		} finally {
			isAdding = false;
		}
	}

	// The note

	function move(place: Place, said: string) {
		// The page is gone when somebody takes it back.
		const shown = note;
		outbox?.change(shown, { place });
		say(said, () => outbox?.change(shown, { place: shown.place }));
		if (history.length > 1 && device.window.width < 768) history.back();
		else void goto('/', { replace: true });
	}
	const togglePin = () => outbox?.change(note, { pinned: !note.pinned });

	/** The phone's own menu, where each label can be on or off. */
	async function chooseLabels(event: Event) {
		const all = labels.current ?? [];
		const items = all.map(({ id, name }) => ({ text: name, checked: note.labels.includes(id) }));
		const index = await showMenu(event, [...items, { text: 'Change labels…' }]);
		if (index === null) return;
		const label = all[index];
		if (!label) return void goto('/labels');
		const isOn = note.labels.includes(label.id);
		const next = isOn ? note.labels.filter((it) => it !== label.id) : [...note.labels, label.id];
		outbox?.change(note, { labels: next });
	}

	async function shareIt() {
		const message = plain({ title, body: text() });
		if (!message) return say('There is nothing to share yet');
		try {
			await Share.share({ message, title: title || undefined });
		} catch {
			// A browser without a share sheet, on most computers.
			await navigator.clipboard?.writeText(message);
			say('The text is copied');
		}
	}

	const actions = $derived(
		note.place === 'bin'
			? [{ label: 'Put back', icon: icons.back, systemImage: 'arrow.uturn.backward', onPress: () => move('notes', 'It is back in your notes') }]
			: [
					{ label: note.pinned ? 'Unpin' : 'Pin', icon: icons.pin, systemImage: note.pinned ? 'pin.slash' : 'pin', onPress: togglePin },
					{ label: 'Share', icon: icons.share, systemImage: 'square.and.arrow.up', onPress: () => void shareIt() },
					{
						label: 'More',
						icon: icons.more,
						systemImage: 'ellipsis',
						menu: [
							note.place === 'archive'
								? { label: 'Out of the archive', icon: icons.unarchive, systemImage: 'tray.and.arrow.up', onPress: () => move('notes', 'It is back in your notes') }
								: { label: 'Archive', icon: icons.archive, systemImage: 'archivebox', onPress: () => move('archive', 'It is in the archive') },
							{ label: 'Delete', icon: icons.trash, systemImage: 'trash', destructive: true, onPress: () => move('bin', 'It is in the bin') }
						]
					}
				]
	);
	/** iOS has symbols of its own, and Material's button takes only words. */
	const onWeb = <Value,>(value: Value) => (device.platform === 'web' ? value : undefined);
	const isSide = $derived(device.window.width >= 768);
</script>

{#snippet checkIcon()}<Icon path={icons.check} size={20} />{/snippet}
{#snippet photoIcon()}<Icon path={icons.photo} size={20} />{/snippet}
{#snippet tagIcon()}<Icon path={icons.tag} size={20} />{/snippet}

{#snippet margin(content?: Snippet)}
	<View class="flex w-14 shrink-0 flex-col items-center border-r border-margin md:w-16">{@render content?.()}</View>
{/snippet}

<Header
	title=""
	back="/"
	native={device.platform === 'ios' && isSide ? false : undefined}
	class="sticky top-0 z-10 bg-background px-2"
	items={outbox ? actions : []}
/>
<ScrollView class="min-h-0 flex-1">
	<View class="flex min-h-full flex-col needs-script">
		<View class="flex flex-row">
			{@render margin()}
			<View class="flex min-w-0 flex-1 flex-col gap-1.5 px-4 pt-3 md:px-6">
				<View class="flex flex-row flex-wrap items-center gap-x-2 gap-y-1.5">
					<Text class="font-digits text-xs {status === 'saved' || status === 'saving' ? 'text-muted-foreground' : 'text-destructive'}" role="status">
						{note.version || note.body ? `${fullTime(note.changed)} · ` : ''}{said}
					</Text>
					{#if note.place !== 'notes'}
						<Text class="text-sm text-muted-foreground">{note.place === 'bin' ? 'In the bin' : 'In the archive'}</Text>
					{/if}
					{#each own as label (label.id)}<Marked text={label.name} color={label.color} />{/each}
				</View>
				{#if note.twinOf}
					<View class="mt-1 flex flex-row flex-wrap items-center gap-x-2 rounded-sm bg-secondary px-3 py-2.5">
						<Text class="text-[15px] text-foreground">
							This note was written on two devices at the same time. Both texts are kept.
						</Text>
						<Button href="/notes/{note.twinOf}" variant="ghost" size="sm">Open the other one</Button>
					</View>
				{/if}
			</View>
		</View>
		<View class="flex flex-row">
			{@render margin()}
			<textarea
				bind:value={title}
				oninput={keep}
				maxlength={LONGEST_TITLE}
				rows="1"
				placeholder="Title"
				aria-label="Title"
				autofocus={isFresh}
				class="paper grows min-w-0 flex-1 bg-transparent px-4 pb-1 pt-1.5 font-strong text-[28px] leading-tight text-foreground md:px-6 md:text-[34px]"
			></textarea>
		</View>
		{#each lines as line, index (line.key)}
			<View class="flex flex-row {index === lines.length - 1 ? 'flex-1' : ''} {line.key > lastOpened ? 'appears' : ''}">
				{#if line.kind === 'check'}
					{#snippet box()}
						<View class="flex h-11 w-11 flex-col items-center justify-center">
							<Checkbox
								bind:checked={line.done}
								label={undefined}
								onchange={() => {
									void impactAsync(ImpactFeedbackStyle.Light).catch(() => {});
									keep();
								}}
							/>
						</View>
					{/snippet}
					{@render margin(box)}
					<textarea
						bind:value={line.text}
						oninput={() => split(index)}
						onkeydown={(event) => keydown(event, index)}
						onfocus={() => (at = line.key)}
						placeholder="Something to do"
						aria-label="Line {index + 1} of the checklist"
						rows="1"
						class="paper grows min-h-[44px] min-w-0 flex-1 bg-transparent px-4 py-2 text-[17px] leading-relaxed md:px-6 {line.done ? 'text-muted-foreground line-through' : 'text-foreground'}"
						{@attach focus(line.key)}
					></textarea>
					{#if at === line.key || !line.text}
						<Button variant="ghost" size="icon" aria-label="Remove the line" systemImage="xmark" ontap={() => remove(index)}>×</Button>
					{/if}
				{:else if line.kind === 'picture'}
					{@render margin()}
					<View class="relative flex-1 px-4 py-2 md:px-6">
						<Image
							src="/pictures/{line.id}"
							alt="A picture in this note"
							class="w-full max-w-xl rounded-sm bg-muted"
							style="aspect-ratio: {line.width} / {line.height}"
						/>
						<View class="flex flex-row">
							<Button variant="ghost" size="sm" ontap={() => remove(index)}>Remove the photo</Button>
						</View>
					</View>
				{:else}
					{@render margin()}
					<textarea
						bind:value={line.text}
						oninput={keep}
						onfocus={() => (at = line.key)}
						maxlength={LONGEST_TEXT}
						rows="1"
						placeholder={lines.length === 1 ? 'Start writing' : ''}
						aria-label="Text"
						class="paper grows min-h-[44px] min-w-0 flex-1 bg-transparent px-4 py-2 text-[17px] leading-relaxed text-foreground md:px-6 {index === lines.length - 1 ? 'min-h-[200px]' : ''}"
						{@attach focus(line.key)}
					></textarea>
				{/if}
			</View>
		{/each}
	</View>
	<PlainEditor {note} />
</ScrollView>
<View class="needs-script sticky bottom-0 flex flex-row border-t border-border bg-background pb-[calc(6px+var(--safe-bottom))] pt-1.5">
	<View class="w-14 shrink-0 md:w-16"></View>
	<View class="flex flex-1 flex-row gap-1 px-1 md:px-3">
		<Button variant="ghost" class={onWeb('px-3')} icon={onWeb(checkIcon)} systemImage="checklist" ontap={addCheck}>To do</Button>
		<Button variant="ghost" class={onWeb('px-3')} icon={onWeb(photoIcon)} systemImage="camera" disabled={isAdding} ontap={addPhoto}>
			{isAdding ? 'Adding…' : 'Photo'}
		</Button>
		<Button variant="ghost" class={onWeb('px-3')} icon={onWeb(tagIcon)} systemImage="tag" ontap={chooseLabels}>Labels</Button>
	</View>
</View>

<style>
	/* On the phone a field is as high as its text by itself. */
	.grows {
		field-sizing: content;
	}
	.appears {
		animation: appear 160ms ease-out;
	}
	@keyframes appear {
		from {
			opacity: 0;
			transform: translateY(-6px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}
</style>
