<script>
	let { id, ontap, children, class: className = '' } = $props();
</script>

<view {id} {ontap} class="items-center rounded-lg px-4 py-2 {className}">
	<text class="text-white">{@render children()}</text>
</view>
