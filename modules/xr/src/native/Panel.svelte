<script>
	import { hasPanels } from '../native.js';

	let { width = 400, height = 300, x, y = 0, z = 0, class: className = '', style = '', children } = $props();

	// Asked once: the element cannot change between a part of the page and a panel.
	const inSpace = hasPanels();
	const id = nextPanelId();
</script>

<script module>
	let count = 0;
	const nextPanelId = () => `sveltynx-xr-panel-${++count}`;
</script>

{#if inSpace}
	<!-- Lynx lays out and draws a transfer-view's children in a view of its own, which the module puts in space. -->
	<transfer-view
		transfer-id={id}
		data-width={width}
		data-height={height}
		data-x={x ?? ''}
		data-y={y}
		data-z={z}
		class={className}
		style="width: {width}px; height: {height}px; {style}"
	>
		{@render children?.()}
	</transfer-view>
{:else}
	<view class={className} style={style}>
		{@render children?.()}
	</view>
{/if}
