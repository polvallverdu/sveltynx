<!-- The bar of the website, and the phone's when it has something the system's bar cannot show. -->
<script>
	import '#platform/controls.css';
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

	let open = $state();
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
			ontap={() => (item.menu ? (open = open === item ? undefined : item) : item.onPress?.())}
		>
			{@render face()}
		</button>
	{/if}
{/snippet}

<view class="sveltynx-header {transparent ? 'sveltynx-header-floating' : ''} {open?.menu ? 'sveltynx-header-open' : ''} {className}">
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
	{#if open?.menu}
		<view class="sveltynx-header-menu">
			{#each open.menu as entry (entry.label)}
				<button
					type="button"
					class="sveltynx-header-entry"
					disabled={entry.disabled}
					ontap={() => {
						open = undefined;
						entry.onPress?.();
					}}
				>
					<text class="sveltynx-header-entry-text {entry.destructive ? 'sveltynx-danger' : ''}">{entry.label}</text>
				</button>
			{/each}
		</view>
	{/if}
</view>
