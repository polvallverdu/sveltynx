<script>
	/** The top of a screen. With `back` it shows an arrow that leads there. */
	let { title, back, actions, class: className = '' } = $props();

	function leave(event) {
		// The screen before this one keeps its scroll and what was typed. A link opened from outside
		// has none, so it goes to the address instead.
		if (history.length > 1) {
			event.preventDefault();
			history.back();
		}
	}
</script>

<view class="header flex flex-row items-center bg-background px-4 {className}">
	{#if back}
		<a href={back} class="-ml-3 flex h-12 w-12 items-center justify-center" aria-label="Back" ontap={leave}>
			<view class="arrow border-foreground"></view>
		</a>
	{/if}
	<text class="flex-1 font-bold text-foreground {back ? 'text-lg' : 'text-3xl'}" role="heading">
		{title}
	</text>
	{@render actions?.()}
</view>

<style>
	.header {
		min-height: 56px;
		margin-top: var(--safe-top);
	}
	.arrow {
		width: 12px;
		height: 12px;
		margin-left: 5px;
		border-style: solid;
		border-width: 0 0 2px 2px;
		transform: rotate(45deg);
	}
</style>
