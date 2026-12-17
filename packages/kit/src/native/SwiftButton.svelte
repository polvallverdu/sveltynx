<script>
	import { requireSwiftUI } from './swift-ui-context.js';

	let {
		children, label, systemImage, role, variant, disabled, tint, foreground, onPress,
		height = 44, 'aria-label': accessibilityLabel, class: className = '', style = ''
	} = $props();

	const host = requireSwiftUI('Button');
	const options = $derived({
		kind: 'button', label, systemImage, role, variant, disabled, tint, foreground,
		accessibilityLabel, overlay: !!children, scheme: host?.()
	});
</script>

<native-swift-ui
	flatten={false}
	{options}
	class={className}
	style="display: flex; flex-direction: row; align-items: center; justify-content: center; gap: 8px; min-width: 44px; height: {height}px; padding: 0 14px 0 {children && systemImage ? 38 : 14}px; {style}"
	onpress={() => {
		if (!disabled) onPress?.();
	}}
>
	{#if children}
		{@render children()}
	{:else if label}
		<text style="opacity: 0; font-size: 17px; padding-right: {systemImage ? 24 : 0}px">{label}</text>
	{/if}
</native-swift-ui>
