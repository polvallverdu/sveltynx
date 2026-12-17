<script>
	let { children, radius = 20, class: className = '', style = '', ...rest } = $props();
	const blur = $derived(`blur(${radius}px)`);
</script>

<x-view class={className} style="backdrop-filter: {blur}; -webkit-backdrop-filter: {blur}; {style}" {...rest}>
	{@render children?.()}
</x-view>
