<script>
	import { requireSwiftUI } from './swift-ui-context.js';

	let {
		label, value, variant = 'automatic', tint, size = 24,
		'aria-label': accessibilityLabel, class: className = '', style = ''
	} = $props();

	const host = requireSwiftUI('ProgressView');
	const options = $derived({ kind: 'progress', label, value, variant, tint, size, accessibilityLabel, scheme: host?.() });
	const circular = $derived(variant === 'circular' || (variant === 'automatic' && value == null));
</script>

<native-swift-ui
	flatten={false}
	{options}
	class={className}
	style="{circular ? `width: ${size}px; height: ${size}px;` : 'align-self: stretch; height: 16px;'} {style}"
></native-swift-ui>
