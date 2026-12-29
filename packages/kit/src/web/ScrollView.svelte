<script>
	import '@sveltynx/kit/styles';
	import '@sveltynx/kit/long-press';
	import '@sveltynx/kit/elements/scroll-view';
	import { webProps } from '@sveltynx/kit/web-props';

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
	{...webProps(rest)}
>{@render children?.()}</scroll-view>
