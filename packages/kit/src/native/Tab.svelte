<script>
	import { setContext } from 'svelte';
	import { TAB } from './tab.js';

	let { name, back, children } = $props();

	// svelte-ignore state_referenced_locally
	setContext(TAB, { name, back });
</script>

{@render children()}
