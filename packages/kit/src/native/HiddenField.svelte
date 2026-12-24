<script>
	// What a form gets of a control that is not a field: `on` when it is checked, as from a browser.
	let { name, checked } = $props();
</script>

{#if name}<input type="hidden" {name} value={checked ? 'on' : ''} disabled={!checked} />{/if}
