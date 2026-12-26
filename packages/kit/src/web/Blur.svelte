<script>
	import View from './View.svelte';

	let { children, radius = 20, lens: _, style = '', ...rest } = $props();
	const blur = $derived(`blur(${radius}px)`);
</script>

<View style="backdrop-filter: {blur}; -webkit-backdrop-filter: {blur}; {style}" {...rest}>
	{@render children?.()}
</View>
