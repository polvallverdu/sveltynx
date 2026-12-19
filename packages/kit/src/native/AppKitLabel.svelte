<script>
	import { requireAppKit, textWidth } from './appkit-context.js';

	// An SF Symbol and its title, as SwiftUI's Label.
	let { label, symbol = '', class: className = '', style = '' } = $props();
	requireAppKit('Label');
</script>

<native-appkit-label
	{label}
	{symbol}
	class={className}
	style="width: {textWidth(label) + (symbol ? 26 : 4)}px; height: 20px; flex-shrink: 0; {style}"
/>
