<script lang="ts">
	import { Icon, Image, Text, View } from '@sveltynx/kit/components';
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
	const place = $derived({ notes: '', archive: 'Archive', bin: 'Bin' }[note.place]);
</script>

<View class="flex min-h-[76px] flex-row {isOpen ? 'bg-secondary' : ''}">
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
				<View class="flex flex-row flex-wrap items-center">
					{#each parts as part, index (index)}
						{#if part.isMatch}
							<Marked text={part.text} />
						{:else}
							<Text class="text-[15px] text-muted-foreground" maxLines={2}>{part.text}</Text>
						{/if}
					{/each}
				</View>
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
