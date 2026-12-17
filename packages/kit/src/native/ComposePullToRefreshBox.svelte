<script>
	import Node from './ComposeNode.svelte';

	let { children, modifiers, onRefresh, ...props } = $props();
</script>

<Node kind="PullToRefreshBox" {props} {modifiers} {children} onrefresh={() => onRefresh?.()} />
