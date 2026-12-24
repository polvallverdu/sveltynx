<script lang="ts">
	import { Button, View } from '@sveltynx/kit/components';
	import { toast } from '#lib/components/ui/Toaster.svelte';
</script>

<View class="flex flex-col gap-3 p-4">
	<Button ontap={() => toast('Saved')}>Saved</Button>
	<Button variant="destructive" ontap={() => toast('It failed', { variant: 'destructive', duration: 5000 })}>
		It failed
	</Button>
</View>
