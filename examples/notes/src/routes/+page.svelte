<script lang="ts">
	import { Icon, List } from '@sveltynx/kit/components';
	import Button from '#lib/components/ui/Button.svelte';
	import Header from '#lib/components/ui/Header.svelte';
	import { readNotes } from '#lib/api.ts';
	import { plus } from '#lib/icons.ts';
	import NoteRow from '#lib/NoteRow.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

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

<view class="flex h-full flex-col">
	<Header title="Notes">
		{#snippet actions()}
			<Button size="icon" variant="ghost" href="/notes/new" aria-label="New note">
				{#snippet icon()}<Icon path={plus} class="text-foreground" />{/snippet}
			</Button>
		{/snippet}
	</Header>
	{#if notes.length}
		<List items={notes} class="flex-1" estimatedHeight={70} onend={more}>
			{#snippet row(note)}<NoteRow {note} />{/snippet}
		</List>
	{:else}
		<view class="flex flex-1 flex-col items-center justify-center gap-4 p-4">
			<text class="text-base text-muted-foreground">You have no notes yet</text>
			<Button href="/notes/new">Write one</Button>
		</view>
	{/if}
</view>
