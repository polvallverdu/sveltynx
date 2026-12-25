<!-- One of the lists: all notes, those with a label, the archive or the bin. -->
<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import Marked from './Marked.svelte';

	interface Props {
		text: string;
		href: string;
		isOn: boolean;
		color?: number;
		onchoose: () => void;
	}

	let { text, href, isOn, color, onchoose }: Props = $props();
</script>

<!-- Without JavaScript it is a link. -->
<a
	{href}
	aria-current={isOn ? 'true' : undefined}
	class="chip flex h-11 shrink-0 flex-col justify-center border-b-2 px-1 {isOn ? 'border-primary' : 'border-transparent hover:border-input'}"
	ontap={(event) => {
		event.preventDefault();
		onchoose();
	}}
>
	{#if color === undefined}
		<View class="px-1 py-1">
			<Text class="text-base {isOn ? 'font-strong text-foreground' : 'text-muted-foreground'}">{text}</Text>
		</View>
	{:else}
		<Marked {text} {color} large />
	{/if}
</a>

<style>
	.chip {
		transition: border-color 150ms;
	}
</style>
