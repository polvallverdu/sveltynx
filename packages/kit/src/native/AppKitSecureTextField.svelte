<script>
	import { requireAppKit } from './appkit-context.js';

	// NSSecureTextField: a password field, which keeps its text out of the pasteboard and screen readers.
	let {
		value = $bindable(''),
		placeholder = '',
		'aria-label': ariaLabel = '',
		onChange,
		onSubmit,
		disabled = false,
		class: className = '',
		style = ''
	} = $props();
	requireAppKit('SecureTextField');

	function set(next) {
		value = next;
		onChange?.(next);
	}
</script>

<native-appkit-secure-text-field
	{value}
	{placeholder}
	label={ariaLabel}
	{disabled}
	class={className}
	style="height: 28px; {style}"
	onchange={(event) => set(event.detail.value)}
	onsubmit={(event) => onSubmit?.(event.detail.value)}
/>
