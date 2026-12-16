<script>
	import { page } from '$app/state';
	let name = $state('Ada');
</script>

<view class="page">
	<text class="title">Home {page.url.pathname}</text>
	<input class="input" bind:value={name} placeholder="Name" aria-label="Name" />
	<text>Hello {name}</text>
	{#each [1, 2, 3] as id}
		<a class="link" href="/posts/{id}"><text>Post {id}</text></a>
	{/each}
	<a class="link" href="/nope"><text>Missing</text></a>
</view>

<style>
	.page { padding: calc(var(--safe-top) + 16px) 16px 16px; }
	.title { font-size: 28px; font-weight: bold; }
	.input { height: 48px; border: 1px solid #ccc; border-radius: 8px; padding: 0 12px; margin: 12px 0; }
	.link { padding: 16px 0; }
</style>
