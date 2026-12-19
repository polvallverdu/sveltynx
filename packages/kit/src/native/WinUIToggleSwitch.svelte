<script>
	import { requireWinUI } from './winui-context.js';

	// ToggleSwitch. Its `label` is what Narrator says: put the words beside it in the page.
	let { value = $bindable(false), onChange, label = '', disabled = false, class: className = '', style = '' } = $props();
	requireWinUI('ToggleSwitch');

	function set(next) {
		value = next;
		onChange?.(next);
	}
</script>

<native-winui-toggle-switch
	{value}
	{label}
	{disabled}
	class={className}
	style="width: 44px; height: 32px; flex-shrink: 0; {style}"
	onchange={(event) => set(event.detail.value)}
/>
