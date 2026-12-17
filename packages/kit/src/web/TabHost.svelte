<script>
	import { page } from '$app/state';

	let { items, bar, children } = $props();

	const active = $derived.by(() => {
		const { pathname } = page.url;
		const around = items.filter(
			({ href }) => pathname === href || pathname.startsWith(href === '/' ? '/' : `${href}/`)
		);
		return around.sort((a, b) => b.href.length - a.href.length)[0]?.href;
	});
</script>

<div class="sveltynx-tab-screens">{@render children()}</div>
<div class="sveltynx-tab-dock">
	{@render bar({ items, active, open: undefined })}
</div>

<style>
	.sveltynx-tab-screens {
		/* For what covers the bar too, such as a sheet. */
		--screen-bottom: var(--safe-bottom);
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		min-height: 100dvh;
		padding-bottom: calc(var(--tab-bar-height, 65px) + var(--safe-bottom));
	}
	.sveltynx-tab-screens > :global(*) {
		--safe-bottom: 0px;
	}
	/* As on the phone, a page fills what the bar leaves. The browser scrolls a longer one. */
	.sveltynx-tab-screens > :global(:only-child) {
		flex-grow: 1;
	}
	.sveltynx-tab-dock {
		position: fixed;
		right: 0;
		bottom: 0;
		left: 0;
		z-index: 10;
	}
</style>
