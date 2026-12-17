<script>
	import { provideSwiftUI, requireSwiftUI } from './swift-ui-context.js';

	let { children, colorScheme, matchContents = false, class: className = '', style = '' } = $props();
	const parent = requireSwiftUI('Host');
	provideSwiftUI(() => colorScheme ?? parent?.());
</script>

<view class={className} style="{matchContents ? 'align-self: flex-start;' : ''} {style}">
	{@render children?.()}
</view>
