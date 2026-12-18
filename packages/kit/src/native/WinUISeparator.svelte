<script>
	import { requireWinUI } from './winui-context.js';

	// A one-pixel divider in Fluent's divider stroke color.
	let { orientation = 'horizontal', class: className = '', style = '' } = $props();
	requireWinUI('Separator');
</script>

<native-winui-separator
	{orientation}
	class={className}
	style="{orientation === 'vertical' ? 'width: 1px; align-self: stretch' : 'height: 1px; align-self: stretch'}; flex-shrink: 0; {style}"
/>
