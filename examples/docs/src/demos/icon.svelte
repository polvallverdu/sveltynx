<script lang="ts">
	import { Icon, View } from '@sveltynx/kit/components';

	const plus = ['M12 5v14', 'M5 12h14'];
	const pin = ['M12 17v5', 'M8 3h8', 'M9 3v7l-3 4v3h12v-3l-3-4v-7'];
</script>

<View class="flex flex-row items-center gap-4 p-4">
	<Icon path={plus} class="text-foreground" />
	<Icon path={pin} size={16} class="text-primary" />
	<Icon path="M12 5v14" size={32} class="text-destructive" />
</View>
