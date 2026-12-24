<script lang="ts">
	import { Button, getDrawer } from '@sveltynx/kit/components';

	const drawer = getDrawer();
</script>

<view class="p-4">
	<Button ontap={() => (drawer.open = true)}>Menu</Button>
</view>
