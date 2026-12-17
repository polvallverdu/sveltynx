<script>
	import { provide } from './compose-colors.svelte.js';

	let { seedColor, colorScheme, colorOverrides, children } = $props();

	provide(() => ({ seedColor, colorScheme, colorOverrides }));
</script>

{@render children()}
