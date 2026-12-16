<!-- A few choices side by side, such as the parts of a page. -->
<script lang="ts" generics="Value extends string">
	interface Props {
		items: readonly { value: Value; label: string }[];
		value?: Value;
		onchange?: (value: Value) => void;
		class?: string;
	}

	let { items, value = $bindable(), onchange, class: className = '' }: Props = $props();

	function choose(next: Value) {
		value = next;
		onchange?.(next);
	}
</script>

<view class="flex flex-row rounded-lg bg-secondary p-1 {className}" role="tablist">
	{#each items as item (item.value)}
		{@const active = item.value === value}
		<button
			type="button"
			role="tab"
			aria-label={item.label}
			aria-selected={active}
			class="flex h-10 flex-1 items-center justify-center rounded-md {active ? 'bg-background' : ''}"
			ontap={() => choose(item.value)}
		>
			<text class="text-sm font-medium {active ? 'text-foreground' : 'text-muted-foreground'}">
				{item.label}
			</text>
		</button>
	{/each}
</view>
