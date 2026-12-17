<script>
	import { provide } from './material.svelte.js';

	let { seedColor, colorScheme, colorOverrides, children } = $props();

	provide(() => ({ seedColor, colorScheme, colorOverrides }));
</script>

{@render children()}
