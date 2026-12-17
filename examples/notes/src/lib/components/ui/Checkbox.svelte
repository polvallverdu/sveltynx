<script lang="ts">
	interface Props {
		checked?: boolean;
		label?: string;
		/** Its name in a form, which gets `on` when it is checked. */
		name?: string;
		disabled?: boolean;
		onchange?: (checked: boolean) => void;
		class?: string;
	}

	let {
		checked = $bindable(false),
		label,
		name,
		disabled = false,
		onchange,
		class: className = ''
	}: Props = $props();

	function toggle() {
		checked = !checked;
		onchange?.(checked);
	}
</script>

<button
	type="button"
	role="checkbox"
	aria-checked={checked}
	aria-label={label}
	{disabled}
	class="flex min-h-12 flex-row items-center gap-3 active:opacity-80 {disabled ? 'opacity-50' : ''} {className}"
	ontap={toggle}
>
	<view
		class="flex h-6 w-6 items-center justify-center rounded border-2 {checked
			? 'border-primary bg-primary'
			: 'border-muted-foreground'}"
	>
		{#if checked}
			<view class="mark border-primary-foreground"></view>
		{/if}
	</view>
	{#if label}<text class="flex-1 text-base text-foreground">{label}</text>{/if}
	{#if name}<input type="hidden" {name} value={checked ? 'on' : ''} disabled={!checked} />{/if}
</button>

<style>
	.mark {
		width: 7px;
		height: 12px;
		margin-top: -3px;
		border-style: solid;
		border-width: 0 2px 2px 0;
		transform: rotate(45deg);
	}
</style>
