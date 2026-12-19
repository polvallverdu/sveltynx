<script>
	import { requireAppKit } from './appkit-context.js';

	// NSSwitch. Its `label` is what VoiceOver says: put the words beside it in the page.
	let { value = $bindable(false), onChange, label = '', disabled = false, class: className = '', style = '' } = $props();
	requireAppKit('Switch');

	function set(next) {
		value = next;
		onChange?.(next);
	}
</script>

<sveltynx-desktop-switch
	{value}
	{label}
	{disabled}
	class={className}
	style="width: 40px; height: 24px; flex-shrink: 0; {style}"
	onchange={(event) => set(event.detail.value)}
/>
