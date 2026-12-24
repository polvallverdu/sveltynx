<script lang="ts">
	import { Button, Header, ScrollView, Text, View } from '@sveltynx/kit/components';
	import { device, openSettings } from 'sveltynx/device';
	import { remind } from '#lib/notifications.ts';

	const isWeb = device.platform === 'web';
	let status = $state<'new' | 'sent' | 'refused' | 'failed'>('new');

	async function start() {
		try {
			status = (await remind('Your tea is ready', '/reminder', 5)) ? 'sent' : 'refused';
		} catch {
			status = 'failed';
		}
	}
</script>

<View class="screen">
	<Header title="Reminder" back="/" />
	<ScrollView class="fill">
		<View class="content">
			<Text class="text quiet">
				{#if status === 'new'}
					{isWeb ? 'Shows a notification.' : 'Shows a notification in 5 seconds.'}
				{:else if status === 'sent'}
					{isWeb ? 'Click it to come back here.' : 'Close the app now, and tap it to come back here.'}
				{:else if status === 'refused'}
					Notifications are off. Turn them on in the settings.
				{:else}
					This browser cannot show one from a page.
				{/if}
			</Text>
			<Button ontap={start}>Remind me</Button>
			{#if status === 'refused' && !isWeb}
				<Button variant="outline" ontap={() => openSettings()}>Open the settings</Button>
			{/if}
		</View>
	</ScrollView>
</View>
