<script>
	import { setContext } from 'svelte';
	import { TAB } from './tab.js';

	// `peek` hears whether a drag back shows where `back` leads.
	// `top` is what the system's bar of tabs covers under the status bar.
	// `covers` is what a bar that floats covers at the bottom.
	let { name, back, peek, top = 0, covers = 0, children } = $props();

	// svelte-ignore state_referenced_locally
	setContext(TAB, {
		name,
		back,
		peek,
		get top() {
			return top;
		},
		get covers() {
			return covers;
		}
	});
</script>

{@render children()}
