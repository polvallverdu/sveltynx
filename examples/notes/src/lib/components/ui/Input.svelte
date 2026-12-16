<script>
	let { value = $bindable(''), label, error, class: className = '', ...rest } = $props();
</script>

<view class="flex flex-col gap-2 {className}">
	{#if label}<text class="text-sm font-medium text-foreground">{label}</text>{/if}
	<input
		bind:value
		aria-label={label}
		class="h-12 rounded-lg border px-3 text-base text-foreground {error
			? 'border-destructive'
			: 'border-border'}"
		{...rest}
	/>
	{#if error}<text class="text-sm text-destructive" role="alert">{error}</text>{/if}
</view>
