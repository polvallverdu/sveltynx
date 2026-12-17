<script lang="ts" generics="Value extends string">
	import Sheet from './Sheet.svelte';

	interface Props {
		items: readonly { value: Value; label: string }[];
		value?: Value;
		label?: string;
		placeholder?: string;
		/** Its name in a form. */
		name?: string;
		disabled?: boolean;
		onchange?: (value: Value) => void;
		class?: string;
	}

	let {
		items,
		value = $bindable(),
		label,
		placeholder = 'Choose',
		name,
		disabled = false,
		onchange,
		class: className = ''
	}: Props = $props();

	let open = $state(false);
	const chosen = $derived(items.find((item) => item.value === value));

	function choose(next: Value, close: () => void) {
		value = next;
		onchange?.(next);
		close();
	}
</script>

<view class="flex flex-col gap-2 {className}">
	{#if label}<text class="text-sm font-medium text-foreground">{label}</text>{/if}
	<button
		type="button"
		{disabled}
		aria-label="{label ?? placeholder}: {chosen?.label ?? ''}"
		class="flex h-12 flex-row items-center justify-between rounded-lg border border-input bg-background px-3 {disabled
			? 'opacity-50'
			: ''}"
		ontap={() => (open = true)}
	>
		<text class="flex-1 text-base {chosen ? 'text-foreground' : 'text-muted-foreground'}">
			{chosen?.label ?? placeholder}
		</text>
		<view class="arrow border-muted-foreground"></view>
	</button>
	{#if name}<input type="hidden" {name} value={value ?? ''} />{/if}
</view>

<Sheet bind:open title={label ?? placeholder}>
	{#snippet children(close)}
		<scroll-view scroll-orientation="vertical" class="options">
			{#each items as item (item.value)}
				<button
					type="button"
					role="option"
					aria-label={item.label}
					aria-selected={item.value === value}
					class="flex h-12 flex-row items-center justify-between active:opacity-70"
					ontap={() => choose(item.value, close)}
				>
					<text class="text-base text-foreground {item.value === value ? 'font-bold' : ''}">
						{item.label}
					</text>
					{#if item.value === value}<view class="mark border-foreground"></view>{/if}
				</button>
			{/each}
		</scroll-view>
	{/snippet}
</Sheet>

<style>
	.options {
		max-height: 400px;
	}
	.arrow,
	.mark {
		border-style: solid;
		border-width: 0 2px 2px 0;
		transform: rotate(45deg);
	}
	.arrow {
		width: 9px;
		height: 9px;
		margin: -4px 4px 0 8px;
	}
	.mark {
		width: 7px;
		height: 13px;
		margin-right: 8px;
	}
</style>
