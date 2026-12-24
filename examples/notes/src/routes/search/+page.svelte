<script lang="ts">
	import { Header, List, Text, View } from '@sveltynx/kit/components';
	import { findNotes } from '#lib/notes.remote.ts';
	import Input from '#lib/components/ui/Input.svelte';
	import NoteRow from '#lib/NoteRow.svelte';

	let query = $state('');
	let found = $state.raw<Awaited<ReturnType<typeof findNotes>> | null>(null);
	let problem = $state('');

	$effect(() => {
		const asked = query.trim();
		problem = '';
		if (!asked) {
			found = null;
			return;
		}
		const isCurrent = () => query.trim() === asked;
		const timer = setTimeout(async () => {
			try {
				const notes = await findNotes({ text: asked });
				if (isCurrent()) found = notes;
			} catch {
				if (isCurrent()) problem = 'The search needs a connection';
			}
		}, 250);
		return () => clearTimeout(timer);
	});
</script>

<View class="flex h-full flex-col">
	<Header title="Search" />
	<Input bind:value={query} placeholder="Find a note" aria-label="Find a note" class="px-4 pb-3" />
	{#if problem}
		<Text class="p-4 text-base text-destructive">{problem}</Text>
	{:else if found && !found.length}
		<Text class="p-4 text-base text-muted-foreground">Nothing has “{query.trim()}” in it</Text>
	{:else if found}
		<List items={found} class="flex-1" estimatedHeight={70}>
			{#snippet row(note)}<NoteRow {note} />{/snippet}
		</List>
	{/if}
</View>
