<script lang="ts">
	import { goto } from '$app/navigation';
	import { Button, Text, View } from '@sveltynx/kit/components';
</script>

<View class="flex flex-col gap-3 p-4">
	<a href="/about"><Text class="text-primary">A link</Text></a>
	<Button ontap={() => goto('/settings')}>Open settings</Button>
	<Button variant="outline" ontap={() => goto('/about', { replace: true })}>
		Replace this screen
	</Button>
	<Button variant="ghost" ontap={() => history.back()}>Back</Button>
</View>
