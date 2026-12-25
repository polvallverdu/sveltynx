<script lang="ts">
	import { Icon, Image, Text, View } from '@sveltynx/kit/components';
	import { device } from 'sveltynx/device';
	import { when } from '#lib/dates.ts';
	import { pin } from '#lib/icons.ts';
	import type { Label, Row } from '#lib/note.ts';
	import Marked from './Marked.svelte';

	interface Props {
		note: Row;
		labels: readonly Label[];
		/** It is open next to the list. */
		isOpen?: boolean;
		/** Not sent yet. */
		isWaiting?: boolean;
		/** What a search found, with the words that were looked for. */
		parts?: { text: string; isMatch: boolean }[];
	}

	let { note, labels, isOpen = false, isWaiting = false, parts }: Props = $props();

	const own = $derived(labels.filter(({ id }) => note.labels.includes(id)));
	// In a narrow window the row becomes the page of its note.
	const name = $derived(device.window.width < 768 ? `note-${note.id}` : 'none');
	const place = $derived({ notes: '', archive: 'Archive', bin: 'Bin' }[note.place]);
</script>

<View
	class="row flex min-h-[76px] flex-row active:bg-secondary {isOpen ? 'bg-secondary' : 'bg-background hover:bg-accent'}"
	style="view-transition-name: {name}"
>
	<View class="flex w-16 shrink-0 flex-col items-end gap-1.5 py-3.5 pr-2.5">
		<Text class="font-digits text-xs text-muted-foreground">{when(note.changed)}</Text>
		{#if note.pinned}<Icon path={pin} size={15} class="text-primary" />{/if}
		{#if isWaiting}<Text class="text-right text-xs text-destructive">not sent</Text>{/if}
	</View>
	<View class="flex min-w-0 flex-1 flex-row gap-3 border-b border-border py-3 pl-3.5 pr-4">
		<View class="flex min-w-0 flex-1 flex-col gap-1">
			<Text class="font-strong text-[17px] leading-snug text-foreground" maxLines={2}>
				{note.title || 'An empty note'}
			</Text>
			{#if parts}
				<!-- One text, so that it breaks as one. -->
				<Text class="text-[15px] leading-snug text-muted-foreground" maxLines={3}>
					{#each parts as part, index (index)}{#if part.isMatch}<Text class="bg-marker-0 text-marker-ink">{part.text}</Text>{:else}{part.text}{/if}{/each}
				</Text>
			{:else if note.preview}
				<Text class="text-[15px] leading-snug text-muted-foreground" maxLines={2}>{note.preview}</Text>
			{/if}
			{#if own.length || note.checks || (parts && place)}
				<View class="mt-0.5 flex flex-row flex-wrap items-center gap-1.5">
					{#each own as label (label.id)}<Marked text={label.name} color={label.color} />{/each}
					{#if note.checks}
						<Text class="font-digits text-xs text-muted-foreground" aria-label="{note.done} of {note.checks} done">
							{note.done}/{note.checks}
						</Text>
					{/if}
					{#if parts && place}<Text class="text-sm text-muted-foreground">{place}</Text>{/if}
				</View>
			{/if}
		</View>
		{#if note.picture}
			<Image src="/pictures/{note.picture}?small" alt="" class="h-14 w-14 shrink-0 rounded-sm bg-muted" />
		{/if}
	</View>
</View>

<style>
	.row {
		transition: background-color 120ms;
	}
</style>
