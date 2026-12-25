<script>
	import '#platform/controls.css';

	let { items, value = $bindable(), onchange, class: className = '' } = $props();

	const at = $derived(items.findIndex((item) => item.value === value));
	const part = $derived(100 / items.length);

	function choose(next) {
		value = next;
		onchange?.(next);
	}
</script>

<view class="sveltynx-segments {className}" role="tablist">
	<!-- What is behind the chosen one slides to the next. -->
	<view class="sveltynx-segments-rail">
		{#if at >= 0}
			<view class="sveltynx-segments-thumb" style="width: {part}%; inset-inline-start: {part * at}%">
				<view class="sveltynx-segments-plate"></view>
			</view>
		{/if}
	</view>
	{#each items as item (item.value)}
		{@const active = item.value === value}
		<button
			type="button"
			role="tab"
			aria-label={item.label}
			aria-selected={active}
			class="sveltynx-segment"
			ontap={() => choose(item.value)}
		>
			<text class="sveltynx-segment-text {active ? 'sveltynx-segment-text-on' : ''}">{item.label}</text>
		</button>
	{/each}
</view>
