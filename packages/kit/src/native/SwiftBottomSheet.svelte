<script>
	import Node from './SwiftNode.svelte';

	// Shown while `isPresented` is true, which is false again once the user closes it.
	let { children, modifiers, isPresented = $bindable(false), onDismiss, ...props } = $props();
</script>

<Node
	kind="BottomSheet"
	props={{ ...props, isPresented }}
	{modifiers}
	{children}
	ondismiss={() => {
		isPresented = false;
		onDismiss?.();
	}}
/>
