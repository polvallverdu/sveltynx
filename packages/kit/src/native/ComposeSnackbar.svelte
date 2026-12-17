<script>
	import Node from './ComposeNode.svelte';

	let { children, modifiers, onAction, ...props } = $props();
</script>

<Node kind="Snackbar" {props} {modifiers} {children} onpress={() => onAction?.()} />
