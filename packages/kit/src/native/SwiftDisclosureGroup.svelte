<script>
	import Node from './SwiftNode.svelte';

	let { children, modifiers, isExpanded = $bindable(false), onIsExpandedChange, ...props } = $props();
</script>

<Node
	kind="DisclosureGroup"
	props={{ ...props, isExpanded }}
	{modifiers}
	{children}
	onchange={(event) => {
		isExpanded = event.detail.value;
		onIsExpandedChange?.(isExpanded);
	}}
/>
