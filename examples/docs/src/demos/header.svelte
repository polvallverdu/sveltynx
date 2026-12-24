<script lang="ts">
	import { Header, View } from '@sveltynx/kit/components';

	const plus = ['M12 5v14', 'M5 12h14'];
</script>

<View class="flex flex-col">
	<Header title="Notes" items={[{ label: 'New note', icon: plus, systemImage: 'plus', href: '/notes/new' }]} />
	<Header title="Note" back="/" />
</View>
