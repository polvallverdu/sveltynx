<script lang="ts">
	import * as Notifications from '@sveltynx/notifications';
	import { Button, Header, Text, View } from '@sveltynx/kit/components';

	const found = Notifications.getLastNotificationResponse();
	let last = $state(found);
	console.info(
		`CHECK NOTE opened with ${JSON.stringify(found?.notification.request.content.data)} ${found?.actionIdentifier} ${found?.userText}`
	);
</script>

<View class="flex h-full flex-col">
	<Header title="Opened" back="/" />
	<View class="flex flex-col gap-3 p-4">
		<Text class="text-foreground">{last?.notification.request.content.title ?? 'Nothing was tapped'}</Text>
		<Button
			ontap={() => {
				Notifications.clearLastNotificationResponse();
				last = Notifications.getLastNotificationResponse();
				console.info(`CHECK NOTE cleared ${last}`);
			}}
		>
			Clear
		</Button>
	</View>
</View>
