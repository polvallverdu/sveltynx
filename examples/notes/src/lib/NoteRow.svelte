<script lang="ts">
	import { Icon } from '@sveltynx/kit/components';
	import { when } from './dates.ts';
	import { pin } from './icons.ts';

	interface Props {
		note: { id: string; title: string; preview: string; pinned: boolean; changed: Date };
	}

	let { note }: Props = $props();
</script>

<a
	href="/notes/{note.id}"
	class="flex flex-col border-b border-border px-4 py-3 active:bg-secondary"
>
	<view class="flex flex-row items-center gap-2">
		{#if note.pinned}<Icon path={pin} size={16} class="text-primary" />{/if}
		<text class="flex-1 overflow-hidden text-ellipsis text-base font-medium text-foreground" text-maxline="1">{note.title}</text>
		<text class="text-sm text-muted-foreground">{when(note.changed)}</text>
	</view>
	<text class="mt-1 overflow-hidden text-ellipsis text-sm text-muted-foreground" text-maxline="1">{note.preview || 'No text'}</text>
</a>
