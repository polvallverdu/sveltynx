<script>
	import { requireAppKit, textWidth } from './appkit-context.js';

	// A hyperlink in the link color, with the pointing hand. With `url` the system opens it.
	let { label, url = '', onPress, class: className = '', style = '' } = $props();
	requireAppKit('Link');
</script>

<native-appkit-link
	{label}
	{url}
	class={className}
	style="width: {textWidth(label) + 6}px; height: 18px; flex-shrink: 0; {style}"
	onpress={() => onPress?.()}
/>
