<script>
	let { children, radius = 20, class: className = '', style = '', ...rest } = $props();
</script>

<native-blur flatten={false} {radius} class={className} {style} {...rest}>{@render children?.()}</native-blur>
