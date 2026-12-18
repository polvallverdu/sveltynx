<script>
	import { requireAppKit, textWidth } from './appkit-context.js';

	// NSButton. `push` is the rounded button, `prominent` takes the accent color, `borderless` has no bezel.
	let { label = '', bezel = 'push', disabled = false, onPress, class: className = '', style = '' } = $props();
	requireAppKit('Button');
	const variant = $derived({ push: 'outlined', prominent: 'filled', borderless: 'text' }[bezel] ?? 'outlined');
</script>

<sveltynx-desktop-button
	{label}
	{disabled}
	{variant}
	class={className}
	style="width: {Math.max(72, textWidth(label) + 32)}px; height: 32px; flex-shrink: 0; {style}"
	onpress={() => onPress?.()}
/>
