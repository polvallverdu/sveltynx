<script>
	import { Icon } from '@sveltynx/kit/components';
	import { when } from './dates.js';
	import { pin } from './icons.js';

	let { note } = $props();
</script>

<a
	href="/notes/{note.id}"
	aria-label={note.title}
	class="flex flex-col border-b border-border px-4 py-3 active:bg-secondary"
>
	<view class="flex flex-row items-center gap-2">
		{#if note.pinned}<Icon path={pin} size={16} class="text-primary" />{/if}
		<text class="flex-1 text-base font-medium text-foreground" text-maxline="1">{note.title}</text>
		<text class="text-sm text-muted-foreground">{when(note.changed)}</text>
	</view>
	<text class="mt-1 text-sm text-muted-foreground" text-maxline="1">{note.preview || 'No text'}</text>
</a>
