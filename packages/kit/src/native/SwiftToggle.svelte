<script>
	import Node from './SwiftNode.svelte';

	let { children, modifiers, isOn = $bindable(false), onIsOnChange, ...props } = $props();
</script>

<Node
	kind="Toggle"
	props={{ ...props, isOn }}
	{modifiers}
	{children}
	onchange={(event) => {
		isOn = event.detail.value;
		onIsOnChange?.(isOn);
	}}
/>
