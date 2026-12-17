<script>
	let {
		children, orientation = 'vertical', scrollEnabled, showsScrollBar, upperThreshold, lowerThreshold, ...rest
	} = $props();
</script>

<scroll-view
	scroll-orientation={orientation}
	enable-scroll={scrollEnabled}
	scroll-bar-enable={showsScrollBar}
	upper-threshold={upperThreshold}
	lower-threshold={lowerThreshold}
	{...rest}
>{@render children?.()}</scroll-view>
