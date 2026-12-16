<script>
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	let { data } = $props();
</script>

<view class="page">
	<text class="title">{data.title} / {page.params.id}</text>
	<button class="link" ontap={() => history.back()}><text>Back</text></button>
	<view class="link" ontap={() => goto(`/posts/${Number(page.params.id) + 1}`)}><text>Next</text></view>
</view>

<style>
	.page { padding: calc(var(--safe-top) + 16px) 16px 16px; }
	.title { font-size: 28px; font-weight: bold; }
	.link { padding: 16px 0; }
</style>
