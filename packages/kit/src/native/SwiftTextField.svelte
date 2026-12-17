<script>
	import Node from './SwiftNode.svelte';

	let { modifiers, text = $bindable(''), onTextChange, onSubmit, ...props } = $props();
</script>

<Node
	kind="TextField"
	props={{ ...props, text }}
	{modifiers}
	onchange={(event) => {
		text = event.detail.value;
		onTextChange?.(text);
	}}
	oncommit={() => onSubmit?.()}
/>
