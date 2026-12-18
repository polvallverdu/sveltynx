<script>
	import { requireAppKit } from './appkit-context.js';

	// A segmented group in the middle of the window's toolbar that picks one view, as SwiftUI's TabView
	// draws its tabs on the Mac. `items` are { id, label, symbol }.
	let { items = [], selected = $bindable(), onSelect } = $props();
	requireAppKit('ToolbarTabs');

	function select(id) {
		selected = id;
		onSelect?.(id);
	}
</script>

<native-appkit-toolbar-tabs
	items={JSON.stringify(items)}
	selected={selected ?? ''}
	style="position: absolute; width: 0; height: 0"
	onselect={(event) => select(event.detail.id)}
/>
