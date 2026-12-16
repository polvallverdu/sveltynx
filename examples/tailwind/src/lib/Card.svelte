<script>
	let { title, children, class: className = '' } = $props();
</script>

<view class="rounded-xl bg-white p-4 {className}">
	<text class="text-lg font-bold text-slate-900">{title}</text>
	{@render children()}
</view>
