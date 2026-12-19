<script>
	import { requireWinUI } from './winui-context.js';

	// TextBox, which keeps its own editing, selection, undo, spelling and IME. Return calls `onSubmit`.
	let { value = $bindable(''), placeholder, 'aria-label': ariaLabel, onChange, onSubmit, disabled = false, class: className = '', style = '' } = $props();
	requireWinUI('TextBox');

	function set(next) {
		value = next;
		onChange?.(next);
	}
</script>

<native-winui-text-box
	{value}
	placeholder={placeholder ?? ''}
	label={ariaLabel ?? ''}
	{disabled}
	class={className}
	style="height: 32px; {style}"
	oninput={(event) => set(event.detail.value)}
	onconfirm={() => onSubmit?.(value)}
/>
