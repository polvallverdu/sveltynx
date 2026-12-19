<script>
	import { requireAppKit } from './appkit-context.js';

	// A disclosure triangle and title that show or hide what is inside, as SwiftUI's DisclosureGroup.
	let { children, label, expanded = $bindable(false), onChange, disabled = false, class: className = '', style = '' } = $props();
	requireAppKit('Disclosure');

	function set(next) {
		expanded = next;
		onChange?.(next);
	}
</script>

<view class={className} style="display: flex; flex-direction: column; align-self: stretch; {style}">
	<native-appkit-disclosure
		{label}
		{expanded}
		{disabled}
		style="align-self: stretch; height: 24px"
		onchange={(event) => set(event.detail.value)}
	/>
	{#if expanded}
		<view style="display: flex; flex-direction: column; gap: 8px; padding: 6px 0 4px 20px">{@render children?.()}</view>
	{/if}
</view>
