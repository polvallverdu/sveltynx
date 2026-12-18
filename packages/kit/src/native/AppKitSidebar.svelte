<script>
	import { requireAppKit } from './appkit-context.js';

	// The window's sidebar: an NSSplitViewController's sidebar with a source list, under the traffic
	// lights, with the toolbar's button that hides it. The page becomes its content pane. `items` are
	// { id, label, symbol, badge }, or sections of them: { title, items }. One sidebar per window.
	let { items = [], selected = $bindable(), onSelect } = $props();
	requireAppKit('Sidebar');

	function select(id) {
		selected = id;
		onSelect?.(id);
	}
</script>

<native-appkit-sidebar
	items={JSON.stringify(items)}
	selected={selected ?? ''}
	style="position: absolute; width: 0; height: 0"
	onselect={(event) => select(event.detail.id)}
/>
