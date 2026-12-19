<script>
	import { actionIds, requireAppKit } from './appkit-context.js';

	// The window's NSToolbar, unified with its title bar. `title` and `subtitle` are the window's.
	// `items` are buttons on the trailing side: { label, symbol, onPress, disabled, menu }, where `symbol`
	// is an SF Symbol and `menu` a list of the same, which makes it an NSMenuToolbarItem.
	let { title, subtitle, items = [] } = $props();
	requireAppKit('Toolbar');
	const actions = $derived(actionIds(items, 'item'));
</script>

<native-appkit-toolbar
	items={JSON.stringify(actions.items)}
	title={title ?? ''}
	subtitle={subtitle ?? ''}
	style="position: absolute; width: 0; height: 0"
	onpress={(event) => actions.found.get(event.detail.id)?.()}
/>
