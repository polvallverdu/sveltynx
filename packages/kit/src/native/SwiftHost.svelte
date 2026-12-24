<script>
	import { theme } from 'sveltynx/device';
	import { enterHost, requireSwiftUI } from './swift-ui-context.js';

	let {
		children, colorScheme, matchContents = false, modifiers, class: className = '', style = '',
		'aria-label': accessibilityLabel, element = $bindable()
	} = $props();
	requireSwiftUI('Host');
	enterHost();

	const applied = $derived(modifiers?.flat(Infinity).filter(Boolean) ?? []);
	// SwiftUI gives Lynx the size it wants, which Lynx uses wherever the style leaves one open. In a
	// column that is the height, as a child fills the width. `matchContents` takes its own width too.
	const hug = $derived(matchContents === true || matchContents?.horizontal ? 'align-self: flex-start;' : '');
</script>

<native-swift-host
	bind:this={element}
	flatten={false}
	kind="Host"
	props={{ colorScheme: colorScheme ?? theme.current }}
	modifiers={applied}
	class={className}
	style="overflow: visible; flex-shrink: 0; {hug} {style}"
	aria-label={accessibilityLabel}
>{@render children?.()}</native-swift-host>
