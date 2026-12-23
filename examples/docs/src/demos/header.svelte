<script lang="ts">
	import Header from '#lib/components/ui/Header.svelte';

	const plus = ['M12 5v14', 'M5 12h14'];
</script>

<view class="flex flex-col">
	<Header title="Notes" items={[{ label: 'New note', icon: plus, systemImage: 'plus', href: '/notes/new' }]} />
	<Header title="Note" back="/" />
</view>
