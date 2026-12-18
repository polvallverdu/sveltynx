<script>
	let { children, maxLines, selectable, style, ...rest } = $props();
	// Lynx sizes the text for maxLines, but draws every line unless the text is clipped (Android).
	const cut = $derived(maxLines ? `overflow: hidden; text-overflow: ellipsis; ${style ?? ''}` : style);
</script>

<text text-maxline={maxLines} text-selection={selectable} style={cut} {...rest}>{@render children?.()}</text>
