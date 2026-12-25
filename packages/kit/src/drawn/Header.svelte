<!-- The bar of the website, and the phone's when it has something the system's bar cannot show. -->
<script>
	import '#platform/controls.css';
	import HeaderMenu from '#platform/HeaderMenu.svelte';
	import Icon from '#platform/Icon.svelte';
	import { leave } from '#platform/leave.js';

	let {
		title,
		back,
		items = [],
		leadingItems = [],
		large = false,
		transparent = false,
		start,
		actions,
		class: className = ''
	} = $props();

	/** The items of the menu that is open, and the button that it hangs from. */
	let open = $state.raw();
	const hasMenu = $derived([...leadingItems, ...items].some((item) => item.menu));
	const round = $derived(`sveltynx-header-button ${transparent ? 'sveltynx-header-plate' : ''}`);

	function follow(event) {
		event.preventDefault();
		leave(back);
	}
</script>

{#snippet button(item)}
	{#snippet face()}
		{#if item.icon}
			<Icon path={item.icon} class={item.destructive ? 'sveltynx-danger' : 'sveltynx-plain'} />
		{:else}
			<text class="sveltynx-header-text {item.destructive ? 'sveltynx-danger' : ''}">{item.label}</text>
		{/if}
	{/snippet}
	{#if item.href}
		<a href={item.href} class={round} aria-label={item.label}>{@render face()}</a>
	{:else}
		<button
			type="button"
			class="{round} {item.disabled ? 'sveltynx-off' : ''}"
			disabled={item.disabled}
			aria-label={item.label}
			aria-haspopup={item.menu ? 'menu' : undefined}
			aria-expanded={item.menu ? open?.label === item.label : undefined}
			ontap={(event) => {
				if (item.menu) open = { label: item.label, items: item.menu, anchor: event.currentTarget };
				else item.onPress?.();
			}}
		>
			{@render face()}
		</button>
	{/if}
{/snippet}

<view class="sveltynx-header {transparent ? 'sveltynx-header-floating' : ''} {open ? 'sveltynx-header-open' : ''} {className}">
	{#if back}
		<a href={back} class="{round} {transparent ? '' : 'sveltynx-header-back'}" aria-label="Back" ontap={follow}>
			<view class="sveltynx-header-arrow"></view>
		</a>
	{/if}
	{#each leadingItems as item (item.label)}{@render button(item)}{/each}
	{@render start?.()}
	{#if transparent}
		<view class="sveltynx-fill"></view>
	{:else}
		<text class="sveltynx-header-title {back && !large ? 'sveltynx-header-title-small' : ''}" role="heading" aria-level="1">
			{title}
		</text>
	{/if}
	{#each items as item (item.label)}{@render button(item)}{/each}
	{@render actions?.()}
	{#if hasMenu}<HeaderMenu {open} onclose={() => (open = undefined)} />{/if}
</view>
