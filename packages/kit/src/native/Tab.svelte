<script>
	import { setContext } from 'svelte';
	import { TAB } from './tab.js';

	// `top` is what the system's bar of tabs covers under the status bar.
	let { name, back, top = 0, children } = $props();

	// svelte-ignore state_referenced_locally
	setContext(TAB, {
		name,
		back,
		get top() {
			return top;
		}
	});
</script>

{@render children()}
