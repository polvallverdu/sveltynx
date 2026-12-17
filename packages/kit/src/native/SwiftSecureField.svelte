<script>
	import Node from './SwiftNode.svelte';

	let { children, modifiers, text = $bindable(''), onTextChange, onSubmit, ...props } = $props();
</script>

<Node
	kind="SecureField"
	props={{ ...props, text }}
	{modifiers}
	{children}
	onchange={(event) => {
		text = event.detail.value;
		onTextChange?.(text);
	}}
	oncommit={() => onSubmit?.()}
/>
