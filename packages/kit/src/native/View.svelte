<script>
	let { children, ...rest } = $props();
</script>

<view {...rest}>{@render children?.()}</view>
