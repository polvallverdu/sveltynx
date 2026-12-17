<script>
	import Node from './ComposeNode.svelte';

	let { children, modifiers, onClick, onDismiss, ...props } = $props();
</script>

<Node
	kind="InputChip"
	props={{ ...props, dismissible: !!onDismiss }}
	{modifiers}
	{children}
	onpress={() => onClick?.()}
	ondismiss={() => onDismiss?.()}
/>
