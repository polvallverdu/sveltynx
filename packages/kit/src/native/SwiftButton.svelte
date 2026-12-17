<script>
	import Node from './SwiftNode.svelte';

	let { children, modifiers, onPress, ...props } = $props();
</script>

<Node kind="Button" {props} {modifiers} {children} onpress={() => onPress?.()} />
