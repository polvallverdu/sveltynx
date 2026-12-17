<script>
	let { children, isPresented = $bindable(false), onDismiss, class: className = '' } = $props();
	let dialog = $state();

	$effect(() => {
		if (!dialog) return;
		if (isPresented && !dialog.open) dialog.showModal();
		else if (!isPresented && dialog.open) dialog.close();
	});

	function closed() {
		if (!isPresented) return;
		isPresented = false;
		onDismiss?.();
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
	bind:this={dialog}
	class={className}
	style="width: 100%; max-width: 640px; max-height: 90vh; margin: auto auto 0; padding: 24px; border: 0; border-radius: 24px 24px 0 0; box-sizing: border-box"
	onclose={closed}
	onclick={(event) => event.target === dialog && dialog.close()}
>
	{@render children?.()}
</dialog>
