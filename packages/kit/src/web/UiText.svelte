<script>
	let { children, textStyle = {}, numberOfLines, class: className = '', style = '' } = $props();
	const css = $derived(
		[
			textStyle.color && `color: ${textStyle.color}`,
			textStyle.fontSize && `font-size: ${textStyle.fontSize}px`,
			textStyle.fontWeight && `font-weight: ${textStyle.fontWeight}`,
			textStyle.lineHeight && `line-height: ${textStyle.lineHeight}px`,
			textStyle.letterSpacing && `letter-spacing: ${textStyle.letterSpacing}px`,
			textStyle.textAlign && `text-align: ${textStyle.textAlign}`,
			numberOfLines &&
				`display: -webkit-box; -webkit-box-orient: vertical; overflow: hidden; -webkit-line-clamp: ${numberOfLines}`
		]
			.filter(Boolean)
			.join('; ')
	);
</script>

<span class={className} style="{css}; {style}">{@render children?.()}</span>
