<script>
	// A line that shows or hides what is under it, with the system's triangle.
	let { children, label, expanded = $bindable(false), onChange, class: className = '', style = '' } = $props();

	function toggle() {
		expanded = !expanded;
		onChange?.(expanded);
	}
</script>

<view class="disclosure {className}" {style}>
	<view role="button" aria-expanded={expanded} aria-label={label} class="header" ontap={toggle}>
		<view class="turn"><view class="chevron" class:open={expanded}></view></view>
		<text class="label">{label}</text>
	</view>
	{#if expanded}<view class="content">{@render children?.()}</view>{/if}
</view>

<style>
	.disclosure {
		display: flex;
		flex-direction: column;
		align-self: stretch;
	}
	.header {
		display: flex;
		flex-direction: row;
		align-items: center;
		gap: 6px;
		min-height: var(--sx-control-height);
		border-radius: var(--sx-control-radius);
	}
	.header:hover {
		background-color: var(--sx-subtle-hover);
	}
	.turn {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 14px;
		height: 14px;
	}
	.chevron {
		width: 5px;
		height: 5px;
		border-style: solid;
		border-color: var(--sx-text-secondary);
		border-width: 0 1.5px 1.5px 0;
		transform: rotate(-45deg);
		transition: transform 0.15s ease-out;
	}
	.open {
		transform: rotate(45deg);
	}
	.label {
		font-size: var(--sx-font-size);
		color: var(--sx-text);
	}
	.content {
		display: flex;
		flex-direction: column;
		padding: 4px 0 4px 20px;
	}
</style>
