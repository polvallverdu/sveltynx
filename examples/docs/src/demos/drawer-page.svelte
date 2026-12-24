<script lang="ts">
	import { Button, getDrawer, View } from '@sveltynx/kit/components';

	const drawer = getDrawer();
</script>

<View class="p-4">
	<Button ontap={() => (drawer.open = true)}>Menu</Button>
</View>
