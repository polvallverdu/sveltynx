<script>
	import { actionIds, requireWinUI, textWidth } from './winui-context.js';

	// DropDownButton: says `label` and opens a MenuFlyout of `items` ({ label, onPress, role, checked,
	// disabled, menu } or { divider: true }).
	let { label = '', items = [], disabled = false, class: className = '', style = '' } = $props();
	requireWinUI('DropDownButton');
	const actions = $derived(actionIds(items, 'item'));
</script>

<native-winui-drop-down-button
	{label}
	options={JSON.stringify(actions.items)}
	{disabled}
	class={className}
	style="width: {textWidth(label) + 56}px; height: 32px; flex-shrink: 0; {style}"
	onselect={(event) => actions.found.get(event.detail.value)?.()}
/>
