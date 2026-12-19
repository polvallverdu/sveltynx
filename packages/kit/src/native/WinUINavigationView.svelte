<script>
	import { requireWinUI } from './winui-context.js';

	// The window's NavigationView pane, as Windows 11 apps have it: on the left over Mica, under a tall
	// title bar that says `title`, with the button that narrows it to icons. The page becomes the
	// content beside it. `items` are { id, label, glyph }, or sections of them: { title, items }.
	// `glyph` is a Segoe Fluent Icons character. `actions` are { id, label, glyph, onPress } at the
	// foot of the pane. One per window.
	let { items = [], actions = [], selected = $bindable(), title = '', onSelect } = $props();
	requireWinUI('NavigationView');
	const named = $derived(actions.map(({ onPress, ...action }, index) => ({ ...action, id: action.id ?? String(index) })));

	function select(id) {
		selected = id;
		onSelect?.(id);
	}
</script>

<native-winui-navigation-view
	items={JSON.stringify(items)}
	actions={JSON.stringify(named)}
	selected={selected ?? ''}
	{title}
	style="position: absolute; width: 1px; height: 1px"
	onselect={(event) => select(event.detail.id)}
	onaction={(event) => actions[named.findIndex((action) => action.id === event.detail.id)]?.onPress?.()}
/>
