<script>
	import '#platform/controls.css';

	let { items, value = $bindable(), onchange, class: className = '' } = $props();

	function choose(next) {
		value = next;
		onchange?.(next);
	}
</script>

<view class="sveltynx-segments {className}" role="tablist">
	{#each items as item (item.value)}
		{@const active = item.value === value}
		<button
			type="button"
			role="tab"
			aria-label={item.label}
			aria-selected={active}
			class="sveltynx-segment {active ? 'sveltynx-segment-on' : ''}"
			ontap={() => choose(item.value)}
		>
			<text class="sveltynx-segment-text {active ? 'sveltynx-segment-text-on' : ''}">{item.label}</text>
		</button>
	{/each}
</view>
