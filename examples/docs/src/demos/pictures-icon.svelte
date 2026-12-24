<script lang="ts">
	import { Icon, View } from '@sveltynx/kit/components';
	import { pin, plus } from '#lib/icons.ts';
</script>

<View class="flex flex-row items-center gap-4 p-4">
	<Icon path={plus} class="text-foreground" />
	<Icon path={pin} size={16} class="text-primary" />
</View>
