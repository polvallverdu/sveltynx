<script>
	import { page } from '$app/state';

	let { items, icon, children, class: className = '' } = $props();

	const active = $derived.by(() => {
		const { pathname } = page.url;
		const around = items.filter(
			({ href }) => pathname === href || pathname.startsWith(href === '/' ? '/' : `${href}/`)
		);
		return around.sort((a, b) => b.href.length - a.href.length)[0]?.href;
	});
</script>

<div class="sveltynx-tab-screens">{@render children()}</div>
<nav class="sveltynx-tab-bar {className}">
	{#each items as item (item.href)}
		<a class="sveltynx-tab" href={item.href} aria-current={active === item.href ? 'page' : undefined}>
			{@render icon?.(item, active === item.href)}
			<span class="sveltynx-tab-label" class:sveltynx-tab-active={active === item.href}>
				{item.label}
			</span>
		</a>
	{/each}
</nav>

<style>
	.sveltynx-tab-screens {
		/* For what covers the bar too, such as a sheet. */
		--screen-bottom: var(--safe-bottom);
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		min-height: 100dvh;
		padding-bottom: calc(61px + var(--safe-bottom));
	}
	.sveltynx-tab-screens > :global(*) {
		--safe-bottom: 0px;
	}
	/* As on the phone, a page fills what the bar leaves. The browser scrolls a longer one. */
	.sveltynx-tab-screens > :global(:only-child) {
		flex-grow: 1;
	}
	.sveltynx-tab-bar {
		position: fixed;
		right: 0;
		bottom: 0;
		left: 0;
		z-index: 10;
		display: flex;
		padding-bottom: var(--safe-bottom);
		background-color: var(--tab-bar-background, var(--screen-background, var(--sveltynx-background)));
		border-top: 1px solid var(--tab-bar-border, #80808040);
	}
	.sveltynx-tab {
		display: flex;
		flex: 1;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		height: 60px;
		color: inherit;
		text-decoration: none;
	}
	.sveltynx-tab-label {
		margin-top: 2px;
		font-size: 12px;
		color: var(--tab-color, #808080);
	}
	.sveltynx-tab-active {
		color: var(--tab-active-color, #ff3e00);
	}
</style>
