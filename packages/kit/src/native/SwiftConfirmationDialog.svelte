<script>
	import Node from './SwiftNode.svelte';

	// Shown while `isPresented` is true, which is false again once the user closes it.
	let { children, modifiers, isPresented = $bindable(false), onDismiss, actions = [], ...props } = $props();
	// `actions` are its buttons: { label, role, onPress }.
	const sent = $derived(actions.map(({ onPress, ...rest }) => rest));
</script>

<Node
	kind="ConfirmationDialog"
	props={{ ...props, isPresented, actions: sent }}
	{modifiers}
	{children}
	onselect={(event) => actions[event.detail.id]?.onPress?.()}
	ondismiss={() => {
		isPresented = false;
		onDismiss?.();
	}}
/>
