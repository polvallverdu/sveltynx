<script>
	import '#platform/controls.css';

	let { value, 'aria-label': label = 'Progress', class: className = '' } = $props();
	const percent = $derived(Math.round(Math.min(100, Math.max(0, value ?? 0))));
</script>

<view
	class="sveltynx-progress {className}"
	role="progressbar"
	aria-label={label}
	aria-valuetext={value === undefined ? undefined : `${percent}%`}
>
	{#if value === undefined}
		<view class="sveltynx-progress-bar sveltynx-progress-slide"></view>
	{:else}
		<view class="sveltynx-progress-bar" style="width: {percent}%"></view>
	{/if}
</view>
