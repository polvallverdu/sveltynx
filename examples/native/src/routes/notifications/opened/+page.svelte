<script lang="ts">
	import * as Notifications from '@sveltynx/notifications';
	import { Button, Header } from '@sveltynx/kit/components';

	const found = Notifications.getLastNotificationResponse();
	let last = $state(found);
	console.info(
		`CHECK NOTE opened with ${JSON.stringify(found?.notification.request.content.data)} ${found?.actionIdentifier} ${found?.userText}`
	);
</script>

<view class="flex h-full flex-col">
	<Header title="Opened" back="/" />
	<view class="flex flex-col gap-3 p-4">
		<text class="text-foreground">{last?.notification.request.content.title ?? 'Nothing was tapped'}</text>
		<Button
			ontap={() => {
				Notifications.clearLastNotificationResponse();
				last = Notifications.getLastNotificationResponse();
				console.info(`CHECK NOTE cleared ${last}`);
			}}
		>
			Clear
		</Button>
	</view>
</view>
