<script>
	import { requireWinUI } from './winui-context.js';

	// PasswordBox, with its reveal button. Return calls `onSubmit`.
	let { value = $bindable(''), placeholder, 'aria-label': ariaLabel, onChange, onSubmit, disabled = false, class: className = '', style = '' } = $props();
	requireWinUI('PasswordBox');

	function set(next) {
		value = next;
		onChange?.(next);
	}
</script>

<native-winui-password-box
	{value}
	placeholder={placeholder ?? ''}
	label={ariaLabel ?? ''}
	{disabled}
	class={className}
	style="height: 32px; {style}"
	oninput={(event) => set(event.detail.value)}
	onconfirm={() => onSubmit?.(value)}
/>
