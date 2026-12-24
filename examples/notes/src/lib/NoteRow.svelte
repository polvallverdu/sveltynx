<script lang="ts">
	import { Icon, Text, View } from '@sveltynx/kit/components';
	import { when } from './dates.ts';
	import { pin } from './icons.ts';

	interface Props {
		note: { id: string; title: string; preview: string; pinned: boolean; changed: Date };
	}

	let { note }: Props = $props();
</script>

<a
	href="/notes/{note.id}"
	class="flex flex-col border-b border-border px-4 py-3 hover:bg-secondary active:bg-secondary md:px-8 md:py-4"
>
	<View class="flex flex-row items-center gap-2">
		{#if note.pinned}<Icon path={pin} size={16} class="text-primary" />{/if}
		<Text class="flex-1 text-base font-medium text-foreground" maxLines={1}>{note.title}</Text>
		<Text class="text-sm text-muted-foreground">{when(note.changed)}</Text>
	</View>
	<Text class="mt-1 text-sm text-muted-foreground" maxLines={1}>{note.preview || 'No text'}</Text>
</a>
