<!-- The menu comes with bits-ui, so it is loaded after the page, and only for a bar that has one. -->
<script>
	import { onMount } from 'svelte';

	let { open, onclose } = $props();
	let Menu = $state.raw();

	const load = async () => {
		Menu = (await import('./Menu.svelte')).default;
	};
	onMount(() => void load().catch(() => {}));
</script>

{#if open && Menu}<Menu {...open} {onclose} />{/if}
