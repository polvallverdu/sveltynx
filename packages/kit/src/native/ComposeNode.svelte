<script>
	import Host from './ComposeHost.svelte';
	import Self from './ComposeNode.svelte';
	import { inHost, requireCompose } from './compose-context.js';

	// One composable. The <Host> around it draws it: this element only describes it.
	let { kind, props, modifiers, children, onpress, onchange, oncommit, onselect, onback, ondismiss, onrefresh, onexpand } = $props();
	// svelte-ignore state_referenced_locally
	requireCompose(kind);
	const hosted = inHost();
	const given = $derived(modifiers?.flat(Infinity).filter(Boolean) ?? []);
	// The phone cannot keep a function, so a modifier that has one gets a number, and answers with it.
	const applied = $derived(given.map(({ handler, ...rest }, id) => (handler ? { ...rest, id } : rest)));
	// Alone on a page, these are as wide as what they show. The others fill the width they are given.
	const HUGS = new Set([
		'Button', 'FilledTonalButton', 'OutlinedButton', 'ElevatedButton', 'TextButton', 'IconButton',
		'FloatingActionButton', 'Text', 'Icon', 'CircularProgressIndicator', 'DropdownMenu', 'AssistChip',
		'SuggestionChip', 'FilterChip', 'InputChip', 'Badge', 'BadgedBox', 'Tooltip',
		'SmallFloatingActionButton', 'LargeFloatingActionButton', 'ExtendedFloatingActionButton',
		'AlertDialog', 'BasicAlertDialog', 'ModalBottomSheet', 'DatePickerDialog'
	]);
	// A switch or a checkbox with a label is a row, and takes the width.
	const hugs = $derived(HUGS.has(kind) || ((kind === 'Switch' || kind === 'Checkbox' || kind === 'RadioButton') && !props?.label));
</script>

{#if hosted}
	<native-compose-node
		flatten={false}
		{kind}
		props={{ ...props }}
		modifiers={applied}
		style="position: absolute; width: 0; height: 0"
		onpress={(event) => onpress?.(event)}
		onchange={(event) => onchange?.(event)}
		oncommit={(event) => oncommit?.(event)}
		onselect={(event) => onselect?.(event)}
		onback={(event) => onback?.(event)}
		ondismiss={(event) => ondismiss?.(event)}
		onrefresh={(event) => onrefresh?.(event)}
		onexpand={(event) => onexpand?.(event)}
		onmodifier={(event) => given[event.detail.id]?.handler?.()}
	>{@render children?.()}</native-compose-node>
{:else}
	<!-- No <Host> around it, so it gets one of its own. -->
	<Host matchContents={hugs}>
		<Self {kind} {props} {modifiers} {children} {onpress} {onchange} {oncommit} {onselect} {onback} {ondismiss} {onrefresh} {onexpand} />
	</Host>
{/if}
