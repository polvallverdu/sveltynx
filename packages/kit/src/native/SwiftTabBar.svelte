<script>
	import { requireSwiftUI } from './swift-ui-context.js';
	import { barItems } from './tab.js';

	let {
		items, active, onSelect, backgroundColor, borderColor, selectedColor, unselectedColor, floating = false,
		class: className = '', style = ''
	} = $props();

	requireSwiftUI('TabBar');
	const options = $derived({
		items: barItems(items),
		active, backgroundColor, borderColor, selectedColor, unselectedColor, floating
	});
</script>

<view
	class={className}
	style="flex-shrink: 0; padding-bottom: var(--safe-bottom); {backgroundColor ? `background-color: ${backgroundColor};` : ''} {style}"
>
	<native-tab-bar
		flatten={false}
		{options}
		style="height: 78px"
		onselect={(event) => onSelect?.(event.detail.href)}
	></native-tab-bar>
</view>
