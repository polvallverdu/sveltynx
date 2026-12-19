<script>
	import { requireAppKit } from './appkit-context.js';

	// NSTextField, which keeps its own editing, selection, undo and spelling.
	let { value = $bindable(''), placeholder, 'aria-label': ariaLabel, onChange, onSubmit, class: className = '', style = '' } = $props();
	requireAppKit('TextField');

	function set(next) {
		value = next;
		onChange?.(next);
	}
</script>

<sveltynx-desktop-text-field
	{value}
	{placeholder}
	label={ariaLabel}
	class={className}
	style="height: 28px; align-self: stretch; {style}"
	oninput={(event) => set(event.detail.value)}
	onconfirm={() => onSubmit?.(value)}
/>
