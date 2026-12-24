<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';

	let name = $state('');
</script>

<View class="gap-4 p-4">
	<Text class="text-xl font-bold">Hello {name || 'you'}</Text>
	<input bind:value={name} placeholder="Your name" />
	<button ontap={() => (name = '')}><Text>Clear</Text></button>
</View>
