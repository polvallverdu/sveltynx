<script>
	import { requireAppKit, textWidth } from './appkit-context.js';

	// NSButton's checkbox, with its title beside it.
	let { value = $bindable(false), onChange, label = '', disabled = false, class: className = '', style = '' } = $props();
	requireAppKit('Checkbox');

	function set(next) {
		value = next;
		onChange?.(next);
	}
</script>

<sveltynx-desktop-checkbox
	{value}
	{label}
	{disabled}
	class={className}
	style="width: {textWidth(label) + 28}px; height: 24px; flex-shrink: 0; {style}"
	onchange={(event) => set(event.detail.value)}
/>
