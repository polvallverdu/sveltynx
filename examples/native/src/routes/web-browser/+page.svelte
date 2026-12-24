<script lang="ts">
	import * as WebBrowser from '@sveltynx/web-browser';
	import { device } from 'sveltynx/device';
	import { Button, Text } from '@sveltynx/kit/components';
	import Checks from '#lib/Checks.svelte';
	import { equal, fails } from '#lib/checks.ts';

	const PAGE = 'http://localhost:3200/page';
	const isPhone = device.platform !== 'web';

	let message = $state('');
	const open = async (options?: WebBrowser.WebBrowserOpenOptions) => {
		message = (await WebBrowser.openBrowserAsync(PAGE, options)).type;
		console.info(`CHECK NOTE web-browser: ${message}`);
	};

	const checks = {
		'lists the browsers': async () => {
			const found = await WebBrowser.getCustomTabsSupportingBrowsersAsync();
			console.info(`CHECK NOTE ${JSON.stringify(found)}`);
			equal(Array.isArray(found.servicePackages), true);
		},
		'starts a browser early': async () => {
			const { servicePackage } = await WebBrowser.warmUpAsync();
			equal(await WebBrowser.mayInitWithUrlAsync(PAGE), servicePackage ? { servicePackage } : {});
			equal(await WebBrowser.coolDownAsync(), servicePackage ? { servicePackage } : {});
		},
		'has no login from before': async () => {
			equal(await WebBrowser.getPendingAuthSessionResultAsync(), null);
		},
		'says what is wrong': async () => {
			if (!isPhone) return;
			await fails(() => WebBrowser.openBrowserAsync('sveltynx-modules://x'), /https/);
			await fails(() => WebBrowser.openBrowserAsync(PAGE, { toolbarColor: 'mud' }), /not a color/);
			if (device.platform === 'android') {
				await fails(() => WebBrowser.openAuthSessionAsync(PAGE, 'other-app://x'), /sveltynx-modules/);
			} else {
				await fails(() => WebBrowser.openAuthSessionAsync(PAGE, '/relative'), /scheme/);
			}
		},
		'is not the page that a login comes back to': () => {
			equal(WebBrowser.maybeCompleteAuthSession().type, 'failed');
		}
	};
</script>

<Checks title="web-browser" {checks}>
	<Text>{message}</Text>
	<Button ontap={() => open()}>Open a page</Button>
	<Button
		variant="outline"
		ontap={() => open({ toolbarColor: '#1d4ed8', showTitle: true, enableDefaultShareMenuItem: true, enableBarCollapsing: true })}
		>Open a blue page</Button
	>
	<Button variant="outline" ontap={() => open({ createTask: false })}>Open a page in this task</Button>
	{#if isPhone}
		<Button
			variant="outline"
			ontap={() => {
				open();
				setTimeout(WebBrowser.dismissBrowser, 4000);
			}}>Open a page for 4 seconds</Button
		>
	{/if}
</Checks>
