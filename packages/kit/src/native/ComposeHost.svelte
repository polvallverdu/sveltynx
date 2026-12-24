<script>
	import { theme } from 'sveltynx/device';
	import { enterHost, requireCompose } from './compose-context.js';
	import { nearest } from './compose-colors.svelte.js';

	let {
		children, colorScheme, seedColor, colorOverrides, matchContents = false, modifiers, class: className = '', style = '',
		'aria-label': accessibilityLabel, element = $bindable()
	} = $props();
	requireCompose('Host');
	enterHost();
	// The colors of a `MaterialTheme` around it.
	const around = nearest();

	const applied = $derived(modifiers?.flat(Infinity).filter(Boolean) ?? []);
	// Compose gives Lynx the size it wants, which Lynx uses wherever the style leaves one open. In a
	// column that is the height, as a child fills the width. `matchContents` takes its own width too.
	const hug = $derived(matchContents === true || !!matchContents?.horizontal);
	// The size Compose measured, as a least size too: Lynx does not always lay a view out again for
	// a measurement that changed after its first layout. A size in a class or a style still applies.
	let size = $state();
	const sized = $derived(size ? `min-height: ${size.height}px;${hug ? ` min-width: ${size.width}px;` : ''}` : '');
</script>

<native-compose-host
	bind:this={element}
	flatten={false}
	kind="Host"
	props={{
		colorScheme: colorScheme ?? around()?.colorScheme ?? theme.current,
		seedColor: seedColor ?? around()?.seedColor,
		colorOverrides: { ...around()?.colorOverrides, ...colorOverrides },
		hugWidth: hug
	}}
	modifiers={applied}
	class={className}
	style="overflow: visible; flex-shrink: 0; {hug ? 'align-self: flex-start;' : ''} {sized} {style}"
	onresize={(event) => (size = event.detail)}
	aria-label={accessibilityLabel}
>{@render children?.()}</native-compose-host>
