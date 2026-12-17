<script>
	import Node from './ComposeNode.svelte';

	let { children, modifiers, ...props } = $props();
</script>

<Node kind="SingleChoiceSegmentedButtonRow" {props} {modifiers} {children} />
