<script>
	let { children, maxLines, selectable, ...rest } = $props();
</script>

<text text-maxline={maxLines} text-selection={selectable} {...rest}>{@render children?.()}</text>
