<script>
	import Node from './ComposeNode.svelte';

	// A window of its own, over the page. `visible` is false again once it is dismissed.
	let { children, modifiers, visible = $bindable(true), onDismissRequest, onConfirm, onDismiss, ...props } = $props();
	const close = () => {
		visible = false;
		onDismissRequest?.();
	};
</script>

<Node kind="AlertDialog" props={{ ...props, visible }} {modifiers} {children} ondismiss={close} onpress={(event) => (event.detail.id === 'confirm' ? onConfirm?.() : onDismiss?.())} />
