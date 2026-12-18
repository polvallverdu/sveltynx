<script>
	import { requireAppKit } from './appkit-context.js';

	// NSTableView: a list of { id, title, subtitle, symbol } rows that scrolls by itself and keeps
	// AppKit's selection, keyboard and VoiceOver. A double click or Return opens a row.
	// `variant` is `inset`, `plain`, `fullWidth` or `bordered`.
	let {
		items = [],
		selected = $bindable(),
		onSelect,
		onOpen,
		variant = 'inset',
		alternatingRows = false,
		label = '',
		class: className = '',
		style = ''
	} = $props();
	requireAppKit('Table');

	function select(id) {
		selected = id;
		onSelect?.(id);
	}
</script>

<native-appkit-table
	items={JSON.stringify(items)}
	selected={selected ?? ''}
	{variant}
	{alternatingRows}
	{label}
	class={className}
	style="align-self: stretch; height: 220px; {style}"
	onselect={(event) => select(event.detail.id)}
	onopen={(event) => onOpen?.(event.detail.id)}
/>
