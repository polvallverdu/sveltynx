<!-- A bar that fills up. Without a value it moves by itself. -->
<script lang="ts">
	interface Props {
		/** From 0 to 100. Leave it out when you do not know how far it is. */
		value?: number;
		/** What a screen reader says. */
		'aria-label'?: string;
		class?: string;
	}
	let { value, 'aria-label': label = 'Progress', class: className = '' }: Props = $props();

	const percent = $derived(Math.round(Math.min(100, Math.max(0, value ?? 0))));
</script>

<view
	class="h-2 w-full overflow-hidden rounded-full bg-input {className}"
	role="progressbar"
	aria-label={label}
	aria-valuetext={value === undefined ? undefined : `${percent}%`}
>
	{#if value === undefined}
		<view class="slide h-2 rounded-full bg-primary"></view>
	{:else}
		<view class="h-2 rounded-full bg-primary" style="width: {percent}%"></view>
	{/if}
</view>

<style>
	.slide {
		width: 40%;
		animation: slide 1200ms ease-in-out infinite;
	}
	@keyframes slide {
		from {
			transform: translateX(-100%);
		}
		to {
			transform: translateX(250%);
		}
	}
</style>
