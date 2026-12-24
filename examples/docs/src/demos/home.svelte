<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';

	let count = $state(0);
</script>

<View class="m-4 rounded-xl bg-primary px-5 py-4" ontap={() => count++}>
	<Text class="text-base font-medium text-primary-foreground">Tapped {count} times</Text>
</View>
