<script>
	import Drawn from '../drawn/TabBar.svelte';
	import TabHost from './TabHost.svelte';

	let { items, children, icon, class: className = '' } = $props();
</script>

<TabHost {items} {children}>
	{#snippet bar(state)}<Drawn {...state} {icon} class={className} />{/snippet}
</TabHost>
