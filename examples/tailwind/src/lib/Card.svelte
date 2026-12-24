<script>
	import { Text, View } from '@sveltynx/kit/components';

	let { title, children, class: className = '' } = $props();
</script>

<View class="rounded-xl bg-white p-4 {className}">
	<Text class="text-lg font-bold text-slate-900">{title}</Text>
	{@render children()}
</View>
