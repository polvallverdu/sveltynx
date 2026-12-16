<script>
	let { onback } = $props();

	$effect(() => {
		// Where the visitor was goes on having the focus when what covered it is gone.
		const before = document.activeElement;
		return () => before?.focus?.();
	});
</script>

<svelte:window onkeydown={(event) => event.key === 'Escape' && onback()} />
