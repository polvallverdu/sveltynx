<script>
	import Icon from './Icon.svelte';

	let { title = '', onBack, items = [], leadingItems = [], transparent = false, class: className = '' } = $props();
	const back = 'M15 5l-7 7 7 7';
	let open = $state();
	// Touches between the buttons go to what is under the bar.
	const floats = 'position: absolute; top: 0; left: 0; right: 0; z-index: 10; pointer-events: none;';
	const plate = $derived(transparent ? 'pointer-events: auto; border-radius: 22px; margin: 0 4px; background: Canvas; color: CanvasText;' : '');
	const box = 'min-width: 44px; height: 44px; padding: 0 8px; display: inline-flex; align-items: center; justify-content: center; background: none; border: 0; color: inherit; font: inherit; cursor: pointer;';
</script>

<header class={className} style="{transparent ? floats : 'position: relative;'} display: flex; align-items: center; height: 56px; padding: 0 4px">
	{#if onBack}
		<button type="button" aria-label="Back" style="{box} {plate}" onclick={() => onBack()}><Icon path={back} /></button>
	{/if}
	{#each leadingItems as item (item.label)}{@render button(item)}{/each}
	<h1 style="flex: 1; margin: 0; padding: 0 12px; font-size: 20px; font-weight: 600; {transparent ? 'visibility: hidden' : ''}">{title}</h1>
	{#each items as item (item.label)}{@render button(item)}{/each}
	{#if open}
		<div role="menu" style="pointer-events: auto; position: absolute; top: 52px; right: 8px; z-index: 10; display: flex; flex-direction: column; min-width: 180px; padding: 4px; border-radius: 12px; background: Canvas; color: CanvasText; box-shadow: 0 8px 30px rgb(0 0 0 / 0.2)">
			{#each open.menu as entry (entry.label)}
				<button
					type="button"
					role="menuitem"
					style="{box} justify-content: flex-start; padding: 0 12px"
					onclick={() => {
						open = undefined;
						entry.onPress?.();
					}}>{entry.label}</button
				>
			{/each}
		</div>
	{/if}
</header>

{#snippet button(item)}
	<button
		type="button"
		aria-label={item.label}
		aria-haspopup={item.menu ? 'menu' : undefined}
		style="{box} {plate}"
		onclick={() => (item.menu ? (open = open === item ? undefined : item) : item.onPress?.())}
	>
		{#if item.icon}<Icon path={item.icon} />{:else}{item.label}{/if}
	</button>
{/snippet}
