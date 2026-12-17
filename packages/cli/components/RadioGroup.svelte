<!-- A list of choices, of which one is chosen. -->
<script lang="ts" generics="Value extends string">
	interface Props {
		items: readonly { value: Value; label: string }[];
		value?: Value;
		/** Text above the choices. */
		label?: string;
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
		name,
		disabled = false,
		onchange,
		class: className = ''
	}: Props = $props();

	function choose(next: Value) {
		value = next;
		onchange?.(next);
	}
</script>

<view class="flex flex-col {disabled ? 'opacity-50' : ''} {className}">
	{#if label}<text class="mb-1 text-sm font-medium text-foreground">{label}</text>{/if}
	{#each items as item (item.value)}
		{@const checked = item.value === value}
		<button
			type="button"
			role="radio"
			aria-checked={checked}
			aria-label={item.label}
			{disabled}
			class="flex min-h-12 flex-row items-center gap-3 active:opacity-80"
			ontap={() => choose(item.value)}
		>
			<view
				class="flex h-6 w-6 items-center justify-center rounded-full border-2 {checked
					? 'border-primary'
					: 'border-muted-foreground'}"
			>
				{#if checked}<view class="h-3 w-3 rounded-full bg-primary"></view>{/if}
			</view>
			<text class="flex-1 text-base text-foreground">{item.label}</text>
		</button>
	{/each}
	{#if name}<input type="hidden" {name} value={value ?? ''} />{/if}
</view>
