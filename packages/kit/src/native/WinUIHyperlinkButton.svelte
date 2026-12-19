<script>
	import { requireWinUI, textWidth } from './winui-context.js';

	// HyperlinkButton. With an http(s) or mailto `url` the system opens it; `onPress` is called either way.
	let { label = '', url = '', onPress, class: className = '', style = '' } = $props();
	requireWinUI('HyperlinkButton');
</script>

<native-winui-hyperlink
	{label}
	{url}
	class={className}
	style="width: {textWidth(label) + 10}px; height: 32px; flex-shrink: 0; {style}"
	onpress={() => onPress?.()}
/>
