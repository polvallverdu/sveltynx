<script>
	import { actionIds, requireWinUI } from './winui-context.js';

	// The MenuFlyout a right click opens over what is inside. `items` are { label, onPress, role,
	// checked, disabled, menu } or { divider: true }. Every other click reaches what is inside.
	let { children, items = [], class: className = '', style = '' } = $props();
	requireWinUI('ContextMenu');
	const actions = $derived(actionIds(items, 'item'));
</script>

<view class={className} style="position: relative; {style}">
	{@render children?.()}
	<native-winui-context-menu
		items={JSON.stringify(actions.items)}
		style="position: absolute; left: 0; top: 0; right: 0; bottom: 0"
		onselect={(event) => actions.found.get(event.detail.id)?.()}
	/>
</view>
