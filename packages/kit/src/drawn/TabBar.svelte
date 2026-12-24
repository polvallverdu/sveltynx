<!-- The bar of `Tabs`, where it is not the system's. Its tabs are links. -->
<script>
	import '#platform/controls.css';

	// `rail` puts it at the side of a wide window.
	let { items, active, open, icon, rail = false, class: className = '' } = $props();
</script>

<view
	class="{rail ? 'sveltynx-tabrail' : 'sveltynx-tabbar'} {className}"
	role={open ? 'tablist' : undefined}
	style={rail ? undefined : 'padding-bottom: var(--safe-bottom)'}
>
	{#each items as item (item.href)}
		{@const on = active === item.href}
		<a
			href={item.href}
			class={rail ? 'sveltynx-tabrail-tab' : 'sveltynx-tabbar-tab'}
			role={open ? 'tab' : undefined}
			aria-label={item.label}
			aria-selected={open ? on : undefined}
			aria-current={!open && on ? 'page' : undefined}
			ontap={(event) => open?.(event, item.href)}
		>
			{@render icon?.(item, on)}
			<text class="sveltynx-tabbar-text {on ? 'sveltynx-tabbar-text-on' : ''}">{item.label}</text>
		</a>
	{/each}
</view>
