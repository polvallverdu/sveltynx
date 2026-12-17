<script>
	import { requireSwiftUI } from './swift-ui-context.js';

	let { children, text, tint, 'aria-label': accessibilityLabel, class: className = '', style = '' } = $props();
	const host = requireSwiftUI('Text');
	const options = $derived({ kind: 'text', label: text, tint, accessibilityLabel, scheme: host?.() });
</script>

{#if children}
	<text class={className} style="{tint ? `color: ${tint};` : ''} {style}" aria-label={accessibilityLabel}>{@render children()}</text>
{:else}
	<native-swift-ui flatten={false} {options} class={className} {style}>
		<text style="opacity: 0; font-size: 17px">{text}</text>
	</native-swift-ui>
{/if}
