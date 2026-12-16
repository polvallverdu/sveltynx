<script lang="ts">
	import { List } from '@sveltynx/kit/components';
	import { readNotes } from '#lib/api.ts';
	import Header from '#lib/components/ui/Header.svelte';
	import Input from '#lib/components/ui/Input.svelte';
	import NoteRow from '#lib/NoteRow.svelte';

	let query = $state('');
	let found = $state.raw<Awaited<ReturnType<typeof readNotes>> | null>(null);
	let problem = $state('');

	$effect(() => {
		const asked = query.trim();
		problem = '';
		if (!asked) {
			found = null;
			return;
		}
		const stop = new AbortController();
		const timer = setTimeout(async () => {
			try {
				const response = await fetch(`/api/notes?q=${encodeURIComponent(asked)}`, {
					signal: stop.signal
				});
				const notes = await readNotes(response);
				if (!stop.signal.aborted) found = notes;
			} catch {
				if (!stop.signal.aborted) problem = 'The search needs a connection';
			}
		}, 250);
		return () => {
			clearTimeout(timer);
			stop.abort();
		};
	});
</script>

<view class="flex h-full flex-col">
	<Header title="Search" />
	<Input bind:value={query} placeholder="Find a note" aria-label="Find a note" class="px-4 pb-3" />
	{#if problem}
		<text class="p-4 text-base text-destructive">{problem}</text>
	{:else if found && !found.length}
		<text class="p-4 text-base text-muted-foreground">Nothing has “{query.trim()}” in it</text>
	{:else if found}
		<List items={found} class="flex-1" estimatedHeight={70}>
			{#snippet row(note)}<NoteRow {note} />{/snippet}
		</List>
	{/if}
</view>
