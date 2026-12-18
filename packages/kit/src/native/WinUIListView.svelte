<script>
	import { requireWinUI } from './winui-context.js';

	// ListView: rows of { id, title, subtitle } that scroll by themselves, with WinUI's selection,
	// keyboard and Narrator. A double click or Enter opens a row.
	let { items = [], selected = $bindable(), onSelect, onOpen, label = '', class: className = '', style = '' } = $props();
	requireWinUI('ListView');

	function select(id) {
		selected = id;
		onSelect?.(id);
	}
</script>

<native-winui-list-view
	items={JSON.stringify(items)}
	selected={selected ?? ''}
	{label}
	class={className}
	style="align-self: stretch; height: 240px; {style}"
	onselect={(event) => select(event.detail.id)}
	onopen={(event) => onOpen?.(event.detail.id)}
/>
