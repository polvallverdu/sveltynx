<!-- Words under a highlighter: the label of a note, and what a search found. -->
<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';

	let { text, color = 0, large = false }: { text: string; color?: number; large?: boolean } = $props();
</script>

<View class="stroke {large ? 'px-2.5 py-1' : 'px-1.5'}" style="background-color: var(--marker-{color})">
	<Text class="{large ? 'text-base' : 'text-sm'} text-marker-ink" maxLines={1}>{text}</Text>
</View>

<style>
	/* A felt tip does not end straight. */
	.stroke {
		border-radius: 2px 9px 3px 7px;
	}
</style>
