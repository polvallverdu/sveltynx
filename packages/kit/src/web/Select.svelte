<!-- The field is the one that is drawn on the phone too. What comes out of it is bits-ui's. -->
<script>
	import './controls.css';
	import { Select } from 'bits-ui';
	import Icon from './Icon.svelte';

	let {
		items,
		value = $bindable(),
		label,
		placeholder = 'Choose',
		name,
		disabled = false,
		onchange,
		class: className = ''
	} = $props();

	let field = $state(null);
	const chosen = $derived(items.find((item) => item.value === value));

	function choose(next) {
		// Choosing the same one again takes it away in bits-ui.
		if (!next || next === value) return;
		value = next;
		onchange?.(next);
	}
</script>

<div class="sveltynx-select {className}">
	{#if label}<span class="sveltynx-select-label">{label}</span>{/if}
	<Select.Root type="single" bind:value={() => value ?? '', choose} {items} {disabled}>
		<Select.Trigger
			bind:ref={field}
			data-sveltynx-box=""
			aria-label={label ?? placeholder}
			class="sveltynx-select-field {disabled ? 'sveltynx-off' : ''}"
		>
			<span class="sveltynx-label {chosen ? '' : 'sveltynx-quiet'}">{chosen?.label ?? placeholder}</span>
			<span class="sveltynx-select-arrow"></span>
		</Select.Trigger>
		<Select.Portal to={field?.closest('dialog') ?? undefined}>
			<Select.Content class="sveltynx-popover sveltynx-popover-wide" sideOffset={4} collisionPadding={8} loop>
				<Select.Viewport>
					{#each items as item (item.value)}
						<Select.Item class="sveltynx-option" value={item.value} label={item.label}>
							<span class="sveltynx-option-text">{item.label}</span>
							{#if item.value === value}<Icon path="M20 6 9 17l-5-5" size={20} />{/if}
						</Select.Item>
					{/each}
				</Select.Viewport>
			</Select.Content>
		</Select.Portal>
	</Select.Root>
	{#if name}<input type="hidden" {name} value={value ?? ''} />{/if}
</div>
