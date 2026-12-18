<script>
	import { requireWinUI, textWidth } from './winui-context.js';

	// Button. `default` is the standard button, `accent` takes the accent color (AccentButtonStyle),
	// `subtle` has no fill until hovered.
	let { label = '', variant = 'default', disabled = false, onPress, class: className = '', style = '' } = $props();
	requireWinUI('Button');
</script>

<native-winui-button
	{label}
	{variant}
	{disabled}
	class={className}
	style="width: {Math.max(80, textWidth(label) + 26)}px; height: 32px; flex-shrink: 0; {style}"
	onpress={() => onPress?.()}
/>
