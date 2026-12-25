<!-- The notes, with what filters them. On a wide window it stays next to the note that is open. -->
<script lang="ts">
	import { confirm } from '@sveltynx/dialogs';
	import { Button, Header, Icon, List, ScrollView, Text, View } from '@sveltynx/kit/components';
	import { device } from 'sveltynx/device';
	import { onMount } from 'svelte';
	import { afterNavigate, goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { getApp, reasonOf } from '#lib/app.svelte.ts';
	import * as icons from '#lib/icons.ts';
	import { PAGE, type Row } from '#lib/note.ts';
	import { findNotes, forgetNotes, getLabels, getNotes } from '#lib/notes.remote.ts';
	import { say } from '#lib/notice.svelte.ts';
	import Chip from './Chip.svelte';
	import NoteRow from './NoteRow.svelte';

	const { view, outbox } = getApp();

	const wanted = $derived({ place: view.place, label: view.label });
	const answer = $derived(getNotes(wanted));
	const labels = $derived(getLabels());

	// The server waits for the answers, so that the page it sends has the notes in it. In the app the
	// list opens at once, with what the device has.
	// svelte-ignore state_referenced_locally
	const served = outbox ? undefined : await Promise.all([answer, labels, view.text && findNotes(view.text)]);
	const first = $derived(answer.current ?? served?.[0]);

	// What came while scrolling, for the list that is shown now.
	let more = $derived.by<{ rows: Row[]; isAll: boolean }>(() => {
		void wanted;
		return { rows: [], isAll: false };
	});
	const all = $derived.by(() => {
		if (!first) return;
		const known = new Set(first.map(({ id }) => id));
		return [...first, ...more.rows.filter(({ id }) => !known.has(id))];
	});
	const rows = $derived(outbox?.arrange(all, view.place, view.label) ?? all ?? []);

	// A search waits until the fingers rest.
	let asked = $state(view.text.trim());
	$effect(() => {
		const text = view.text.trim();
		const timer = setTimeout(() => (asked = text), text ? 250 : 0);
		return () => clearTimeout(timer);
	});
	const isSearching = $derived(view.text.trim() !== '');
	const search = $derived(asked ? findNotes(asked) : undefined);
	const found = $derived(search?.current ?? (served?.[2] || undefined));

	const open = $derived(page.params.id);
	const title = $derived(
		{ notes: 'Notes', archive: 'Archive', bin: 'Bin' }[view.place]
	);
	const names = $derived(labels.current ?? served?.[1] ?? []);
	const isSide = $derived(device.window.width >= 768);

	let isLoading = false;
	async function loadMore() {
		const last = all?.at(-1);
		if (isLoading || more.isAll || !last || (first?.length ?? 0) < PAGE) return;
		isLoading = true;
		const { id, pinned, changed } = last;
		try {
			const next = await getNotes({ ...wanted, after: { id, pinned, changed } });
			more = { rows: [...more.rows, ...next], isAll: next.length < PAGE };
		} catch {
			// Without a connection the list ends here. Scrolling again tries again.
		} finally {
			isLoading = false;
		}
	}

	/** Another device may have changed something. */
	async function refresh() {
		const at = Date.now();
		try {
			await answer.refresh();
			outbox?.listed(at);
		} catch {
			// The list stays as it was.
		}
	}
	afterNavigate(({ from, to }) => {
		if (from && to?.route.id === '/(app)') void refresh();
	});
	onMount(() => {
		if (device.platform !== 'web') return;
		const online = () => void outbox?.flush().then(refresh);
		const focus = () => void refresh();
		addEventListener('online', online);
		addEventListener('focus', focus);
		return () => {
			removeEventListener('online', online);
			removeEventListener('focus', focus);
		};
	});
	// Another device ended this login. The server then sends everybody to `/welcome`.
	$effect(() => {
		if (answer.error && reasonOf(answer.error).status === 401) void invalidateAll();
	});

	/** In a wide window a note takes the place of the one that was open. */
	function openNote(event: Event, id: string) {
		if (!isSide || !page.params.id) return;
		event.preventDefault();
		void goto(`/notes/${id}`, { replace: true });
	}

	async function emptyBin() {
		const isSure = await confirm('Empty the bin?', 'The notes in it are gone for good.', {
			ok: 'Empty it',
			destructive: true
		});
		if (!isSure) return;
		try {
			await forgetNotes(null).updates(answer.withOverride(() => []));
		} catch (error) {
			say(reasonOf(error).message);
		}
	}
</script>

{#snippet empty(heading: string, text: string)}
	<View class="flex flex-1 flex-row">
		<View class="flex flex-1 flex-col gap-2 pl-20 pr-4 pt-6">
			<Text class="font-strong text-xl text-foreground" role="status">{heading}</Text>
			<Text class="text-base text-muted-foreground">{text}</Text>
		</View>
	</View>
{/snippet}

<View class="flex h-full min-h-0 flex-1 flex-col bg-background">
	<Header
		{title}
		native={device.platform === 'ios' && isSide ? false : undefined}
		class="sticky top-0 z-10 bg-background px-4"
		items={[
			...(view.place === 'bin' && rows.length
				? [{ label: 'Empty the bin', icon: icons.trash, systemImage: 'trash.slash', onPress: () => void emptyBin() }]
				: []),
			{ label: 'Settings', icon: icons.settings, systemImage: 'gearshape', href: '/settings' },
			{
				label: 'More',
				icon: icons.more,
				systemImage: 'ellipsis',
				menu: [
					{ label: 'All notes', icon: icons.notes, systemImage: 'note.text', onPress: () => view.show('notes') },
					{ label: 'Archive', icon: icons.archive, systemImage: 'archivebox', onPress: () => view.show('archive') },
					{ label: 'Bin', icon: icons.trash, systemImage: 'trash', onPress: () => view.show('bin') },
					{ label: 'Labels', icon: icons.tag, systemImage: 'tag', onPress: () => void goto('/labels') }
				]
			}
		]}
	/>
	<form
		action="/"
		role="search"
		class="flex flex-row items-center border-b border-border"
		onsubmit={(event) => {
			event.preventDefault();
			asked = view.text.trim();
		}}
	>
		<View class="flex w-16 shrink-0 flex-col items-end border-r border-margin py-3 pr-2.5">
			<Icon path={icons.search} size={20} class="text-muted-foreground" />
		</View>
		<input
			name="q"
			bind:value={view.text}
			placeholder="Search everything"
			aria-label="Search everything"
			autocapitalize="none"
			class="paper h-12 min-w-0 flex-1 bg-transparent px-3.5 text-[17px] text-foreground"
		/>
		{#if view.text}
			<Button variant="ghost" size="sm" ontap={() => (view.text = '')}>Clear</Button>
		{/if}
	</form>
	{#if !isSearching}
		<View class="flex flex-row border-b border-border">
			<View class="w-16 shrink-0 border-r border-margin"></View>
			<ScrollView orientation="horizontal" class="h-12 min-w-0 flex-1" showsScrollBar={false}>
				<View class="flex h-12 flex-row items-center gap-2 px-1.5">
					<Chip text="All" href="/" isOn={view.place === 'notes' && !view.label} onchoose={() => view.show('notes')} />
					{#each names as label (label.id)}
						<Chip
							text={label.name}
							color={label.color}
							href="/?label={label.id}"
							isOn={view.label === label.id}
							onchoose={() => view.show('notes', view.label === label.id ? undefined : label.id)}
						/>
					{/each}
				</View>
			</ScrollView>
		</View>
	{/if}

	<View class="relative flex min-h-0 flex-1 flex-col">
	{#if isSearching}
		{#if found?.length}
			<List items={found} class="min-h-0 flex-1" estimatedHeight={88}>
				{#snippet row(note)}
					<a href="/notes/{note.id}" class="row hover:bg-accent active:bg-secondary" ontap={(event) => openNote(event, note.id)}>
						<NoteRow {note} labels={names} parts={note.parts} isOpen={note.id === open} />
					</a>
				{/snippet}
			</List>
		{:else if search?.error}
			{@render empty('The search needs a connection', 'The notes that you have seen are still in the list.')}
		{:else if found}
			{@render empty('Nothing with these words', 'Beginnings of words are enough: “tom” finds tomatoes.')}
		{:else}
			{@render empty('', '')}
		{/if}
	{:else if rows.length}
		<List items={rows} class="min-h-0 flex-1" estimatedHeight={88} onend={loadMore}>
			{#snippet row(note)}
				<a href="/notes/{note.id}" class="row hover:bg-accent active:bg-secondary" ontap={(event) => openNote(event, note.id)}>
					<NoteRow
						{note}
						labels={names}
						isOpen={note.id === open}
						isWaiting={['waiting', 'refused'].includes(outbox?.state(note.id) ?? '')}
					/>
				</a>
			{/snippet}
		</List>
	{:else if answer.error}
		{@render empty('The notes did not come', reasonOf(answer.error).message)}
		<View class="flex flex-row pb-6 pl-20"><Button variant="outline" ontap={() => answer.refresh()}>Try again</Button></View>
	{:else if !first}
		{@render empty('', '')}
	{:else if view.place === 'bin'}
		{@render empty('The bin is empty', 'Notes stay here for 30 days before they are gone.')}
	{:else if view.place === 'archive'}
		{@render empty('Nothing in the archive', 'Put notes here that you are done with, and want to keep.')}
	{:else if view.label}
		{@render empty('No note has this label', 'Open a note and press the label button to give it one.')}
	{:else}
		{@render empty('An empty page', 'Write the first thing that is on your mind.')}
	{/if}
		<!-- The line of the margin goes on to the end of the page, over the rows. -->
		<View class="pointer-events-none absolute bottom-0 left-16 top-0 -ml-px w-px bg-margin" user-interaction-enabled={false} />
	</View>

	<View class="sticky bottom-0 flex flex-row justify-end border-t border-border bg-background px-4 pb-[calc(10px+var(--safe-bottom))] pt-2.5">
		<Button href="/notes/new" systemImage="square.and.pencil">New note</Button>
	</View>
</View>

<style>
	.row {
		transition: background-color 120ms;
	}
</style>
