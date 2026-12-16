<script>
	let { title, description, children, class: className = '' } = $props();
</script>

<view class="flex flex-col rounded-xl border border-border bg-card p-4 {className}">
	{#if title}<text class="text-lg font-bold text-foreground">{title}</text>{/if}
	{#if description}<text class="mt-1 text-sm text-muted-foreground">{description}</text>{/if}
	{@render children?.()}
</view>
