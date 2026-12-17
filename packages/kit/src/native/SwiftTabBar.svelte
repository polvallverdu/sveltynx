<script>
	import { requireSwiftUI } from './swift-ui-context.js';

	let {
		items, active, onSelect, backgroundColor, borderColor, selectedColor, unselectedColor, floating = false,
		class: className = '', style = ''
	} = $props();

	requireSwiftUI('TabBar');
	const options = $derived({
		items: items.map(({ href, label, systemImage, iconPath }) => ({
			href, label, systemImage,
			iconPath: iconPath == null ? undefined : [iconPath].flat().map((line) => `M0 0${line}`).join('')
		})),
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
