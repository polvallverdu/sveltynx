<script lang="ts">
	import { Progress, Text, View } from '@sveltynx/kit/components';

	let sent = $state(60);
</script>

<View class="flex flex-col gap-4 p-4">
	<Progress value={sent} aria-label="Upload" />
	<Progress aria-label="Waiting for the server" />
	<Text class="text-muted-foreground">{sent}% sent</Text>
</View>
