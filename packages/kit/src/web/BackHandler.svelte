<script>
	let { onback } = $props();

	const takeFocus = (node) => {
		// Where the visitor was gets the focus again when what covered it is gone.
		const before = document.activeElement;
		if (!node.parentElement.contains(before)) node.focus();
		return () => before?.focus?.();
	};
</script>

<svelte:window onkeydown={(event) => event.key === 'Escape' && onback()} />
<span tabindex="-1" style="position: absolute; outline: none;" {@attach takeFocus}></span>
