<!-- The options come up in a sheet. -->
<script>
	import '#platform/controls.css';
	import BackHandler from '#platform/BackHandler.svelte';

	let {
		items,
		value = $bindable(),
		label,
		placeholder = 'Choose',
		name,
		disabled = false,
		onchange,
		class: className = ''
	} = $props();

	let open = $state(false);
	const chosen = $derived(items.find((item) => item.value === value));
	const title = $derived(label ?? placeholder);
	const close = () => (open = false);

	function choose(next) {
		value = next;
		onchange?.(next);
		close();
	}
</script>

<view class="sveltynx-select {className}">
	{#if label}<text class="sveltynx-select-label">{label}</text>{/if}
	<button
		type="button"
		{disabled}
		aria-label="{title}: {chosen?.label ?? ''}"
		class="sveltynx-select-field {disabled ? 'sveltynx-off' : ''}"
		ontap={() => (open = true)}
	>
		<text class="sveltynx-label {chosen ? '' : 'sveltynx-quiet'}">{chosen?.label ?? placeholder}</text>
		<view class="sveltynx-select-arrow"></view>
	</button>
	{#if name}<input type="hidden" {name} value={value ?? ''} />{/if}
</view>

{#if open}
	<view class="sveltynx-sheet">
		<view class="sveltynx-sheet-dim" role="button" aria-label="Close" ontap={close}></view>
		<view class="sveltynx-sheet-box" role="dialog" aria-label={title}>
			<BackHandler onback={close} />
			<view class="sveltynx-sheet-grip"></view>
			<text class="sveltynx-sheet-title">{title}</text>
			<scroll-view scroll-orientation="vertical" class="sveltynx-select-options">
				{#each items as item (item.value)}
					<button
						type="button"
						role="option"
						aria-label={item.label}
						aria-selected={item.value === value}
						class="sveltynx-select-option"
						ontap={() => choose(item.value)}
					>
						<text class="sveltynx-select-text {item.value === value ? 'sveltynx-bold' : ''}">{item.label}</text>
						{#if item.value === value}<view class="sveltynx-select-mark"></view>{/if}
					</button>
				{/each}
			</scroll-view>
		</view>
	</view>
{/if}
