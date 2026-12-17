<script>
	import Node from './ComposeNode.svelte';

	let { children, modifiers, ...props } = $props();
</script>

<Node kind="MultiChoiceSegmentedButtonRow" {props} {modifiers} {children} />
