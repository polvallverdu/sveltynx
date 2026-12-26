<script lang="ts">
	import { Button, Header, ScrollView, View } from '@sveltynx/kit/components';

	const pages = ['motion', 'music', 'glass', 'large-screens', 'bridge', 'shared-objects', 'element', 'list', 'async', 'remote', 'drawer', 'bars/large', 'keyboard/search', 'keyboard/form', 'keyboard/choices', 'keyboard/chat', 'controls/system', 'controls/drawn', 'controls/scroll', 'fetch', 'websocket', 'crypto', 'network', 'haptics', 'secure-store', 'local-authentication', 'location', 'notifications', 'clipboard', 'sharing', 'image-picker', 'camera', 'pictures', 'file-system', 'sqlite', 'kv-store', 'updates', 'dialogs', 'slider', 'changing-text', 'web-browser', 'auth-session', 'sign-in', 'google-sign-in', 'apple-authentication', 'localization', 'intl', 'keep-awake', 'screen-orientation', 'application', 'device', 'store-review', 'purchases', 'battery', 'brightness', 'speech', 'sensors', 'mail-composer', 'calendar', 'contacts', 'audio', 'playlist', 'recording', 'video', 'camera-capture', 'dev-client', 'widgets', 'hot-reload', 'web-view', 'maps'];
</script>

<View class="flex h-full flex-col">
	<Header title="Native modules" />
	<ScrollView class="flex-1">
		<View class="flex flex-col gap-3 p-4">
			{#each pages as page (page)}
				<Button variant="outline" href="/{page}">{page}</Button>
			{/each}
		</View>
	</ScrollView>
</View>
