<script>
	import { requireSwiftUI } from './swift-ui-context.js';

	let {
		children, label, systemImage, isOn = $bindable(false), onIsOnChange, variant, disabled, tint,
		'aria-label': accessibilityLabel, class: className = '', style = ''
	} = $props();

	const host = requireSwiftUI('Toggle');
	const options = $derived({
		kind: 'toggle', label, systemImage, variant, isOn, disabled, tint, accessibilityLabel,
		overlay: !!children, scheme: host?.()
	});
</script>

<native-swift-ui
	flatten={false}
	{options}
	class={className}
	style="display: flex; flex-direction: row; align-items: center; min-height: 44px; min-width: 64px; {label || children ? 'align-self: stretch;' : 'align-self: flex-start;'} {style}"
	onchange={(event) => {
		if (disabled) return;
		isOn = event.detail.isOn;
		onIsOnChange?.(isOn);
	}}
>
	{#if children}<view style="margin-right: 72px">{@render children()}</view>{/if}
</native-swift-ui>
