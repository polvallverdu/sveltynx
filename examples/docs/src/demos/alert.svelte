<script lang="ts">
	import { Icon, View } from '@sveltynx/kit/components';
	import Alert from '#lib/components/ui/Alert.svelte';

	const info = ['M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18', 'M12 11v5', 'M12 8h.01'];
	const warning = ['M12 3L2 20h20L12 3', 'M12 10v4', 'M12 17h.01'];
</script>

<View class="flex flex-col gap-3 p-4">
	<Alert title="Heads up" description="Your notes are saved on this phone.">
		{#snippet icon()}<Icon path={info} class="text-foreground" />{/snippet}
	</Alert>
	<Alert variant="destructive" title="It failed" description="Check your connection and try again.">
		{#snippet icon()}<Icon path={warning} class="text-destructive" />{/snippet}
	</Alert>
</View>
