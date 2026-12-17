<script>
	import Node from './SwiftNode.svelte';

	let { children, modifiers, ...props } = $props();
</script>

<Node kind="GlassEffectContainer" {props} {modifiers} {children} />
