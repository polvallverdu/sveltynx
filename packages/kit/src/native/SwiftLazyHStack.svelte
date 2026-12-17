<script>
	import Node from './SwiftNode.svelte';

	let { children, modifiers, ...props } = $props();
</script>

<Node kind="LazyHStack" {props} {modifiers} {children} />
