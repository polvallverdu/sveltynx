<script>
	import { device } from 'sveltynx/device';

	let {
		children, orientation = 'vertical', scrollEnabled, showsScrollBar, upperThreshold, lowerThreshold, ...rest
	} = $props();
</script>

<scroll-view
	scroll-orientation={orientation}
	enable-scroll={scrollEnabled}
	scroll-bar-enable={showsScrollBar ?? (device.platform === 'desktop' ? true : undefined)}
	scroll-bar-auto-hide={device.scrollbarAutoHide}
	upper-threshold={upperThreshold}
	lower-threshold={lowerThreshold}
	{...rest}
>{@render children?.()}</scroll-view>
