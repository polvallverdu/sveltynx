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
	role="switch"
	aria-checked={checked}
	aria-label={label}
	{disabled}
	class="flex min-h-12 flex-row items-center justify-between gap-3 {disabled
		? 'opacity-50'
		: ''} {className}"
	ontap={toggle}
>
	{#if label}<text class="flex-1 text-base text-foreground">{label}</text>{/if}
	<view class="h-8 w-14 rounded-full p-1 {checked ? 'bg-primary' : 'bg-input'}">
		<view
			class="h-6 w-6 rounded-full transition-transform duration-150 {checked
				? 'translate-x-6 bg-primary-foreground'
				: 'translate-x-0 bg-muted-foreground'}"
		></view>
	</view>
	{#if name}<input type="hidden" {name} value={checked ? 'on' : ''} disabled={!checked} />{/if}
</button>
