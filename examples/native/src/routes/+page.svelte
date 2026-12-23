<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import Header from '#lib/components/ui/Header.svelte';

	const pages = ['bridge', 'shared-objects', 'element', 'list', 'drawer', 'bars/large', 'keyboard/search', 'keyboard/form', 'keyboard/choices', 'keyboard/chat', 'fetch', 'websocket', 'crypto', 'network', 'haptics', 'secure-store', 'local-authentication', 'location', 'notifications', 'clipboard', 'sharing', 'image-picker', 'camera', 'pictures', 'file-system', 'sqlite', 'kv-store', 'updates', 'dialogs', 'slider', 'web-browser', 'auth-session', 'sign-in', 'google-sign-in', 'apple-authentication', 'localization', 'intl', 'keep-awake', 'screen-orientation', 'application', 'device', 'store-review', 'purchases', 'battery', 'brightness', 'speech', 'sensors', 'mail-composer', 'calendar', 'contacts', 'audio', 'playlist', 'recording', 'video', 'camera-capture', 'dev-client', 'widgets', 'hot-reload', 'web-view', 'maps'];
</script>

<view class="flex h-full flex-col">
	<Header title="Native modules" />
	<scroll-view scroll-orientation="vertical" class="flex-1">
		<view class="flex flex-col gap-3 p-4">
			{#each pages as page (page)}
				<Button variant="outline" href="/{page}">{page}</Button>
			{/each}
		</view>
	</scroll-view>
</view>
