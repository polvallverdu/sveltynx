<script>
	import Node from './ComposeNode.svelte';

	let { children, modifiers, onClick, ...props } = $props();
</script>

<Node kind="SuggestionChip" {props} {modifiers} {children} onpress={() => onClick?.()} />
