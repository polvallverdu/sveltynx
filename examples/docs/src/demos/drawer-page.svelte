<script lang="ts">
	import { getDrawer } from '@sveltynx/kit/components';
	import Button from '#lib/components/ui/Button.svelte';

	const drawer = getDrawer();
</script>

<view class="p-4">
	<Button ontap={() => (drawer.open = true)}>Menu</Button>
</view>
