<script lang="ts">
	import { Button, getDrawer, Header, List, Text, View } from '@sveltynx/kit/components';
	import { device } from 'sveltynx/device';
	import { readNotes } from '#lib/api.ts';
	import { menu, plus } from '#lib/icons.ts';
	import NoteRow from '#lib/NoteRow.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const drawer = device.platform === 'desktop' ? undefined : getDrawer();

	// What was loaded while scrolling goes away when the server sends the first part again.
	let notes = $derived(data.notes);
	let loading = false;

	async function more() {
		if (loading || notes.length >= data.total) return;
		loading = true;
		const before = notes;
		try {
			const response = await fetch(`/api/notes?after=${notes.length}`);
			const next = await readNotes(response);
			if (notes === before) notes = [...notes, ...next];
		} catch {
			// Without a connection the list ends here. Scrolling again tries again.
		} finally {
			loading = false;
		}
	}
</script>

<View class="flex h-full flex-col">
	<Header
		title="Notes"
		leadingItems={drawer ? [{ label: 'Menu', icon: menu, systemImage: 'line.3.horizontal', onPress: () => (drawer.open = true) }] : []}
		items={[{ label: 'New note', icon: plus, systemImage: 'square.and.pencil', href: '/notes/new' }]}
	/>
	{#if notes.length}
		<List items={notes} class="flex-1" estimatedHeight={70} onend={more}>
			{#snippet row(note)}<NoteRow {note} />{/snippet}
		</List>
	{:else}
		<View class="flex flex-1 flex-col items-center justify-center gap-4 p-4">
			<Text class="text-base text-muted-foreground">You have no notes yet</Text>
			<Button href="/notes/new">Write one</Button>
		</View>
	{/if}
</View>
