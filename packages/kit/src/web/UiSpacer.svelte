<script>
	let { flexible = false, size } = $props();
</script>

<div style="flex-grow: {flexible ? 1 : 0}; flex-shrink: 0; flex-basis: {size ?? 0}px"></div>
