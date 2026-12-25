<!-- Nothing here has a name, so the phone opens it its own way: forward and backward. -->
<script lang="ts">
	import { Header, Text, View } from '@sveltynx/kit/components';
</script>

<View class="flex h-full flex-col">
	<Header title="Settings" back="/motion" />
	<View class="flex flex-col gap-6 p-6">
		{#each ['Account', 'Notifications', 'Privacy', 'Storage'] as item (item)}<Text class="text-base">{item}</Text>{/each}
	</View>
</View>
