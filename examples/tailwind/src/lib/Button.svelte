<script>
	import { Text, View } from '@sveltynx/kit/components';

	let { id, ontap, children, class: className = '' } = $props();
</script>

<View {id} {ontap} class="items-center rounded-lg px-4 py-2 {className}">
	<Text class="text-white">{@render children()}</Text>
</View>
