<script lang="ts">
	import * as AppleAuthentication from '@sveltynx/apple-authentication';
	import { device } from 'sveltynx/device';
	import Checks from '#lib/Checks.svelte';
	import { equal, fails } from '#lib/checks.ts';

	const checks = {
		'says if it is there': async () => {
			equal(await AppleAuthentication.isAvailableAsync(), device.platform === 'ios');
		},
		'says what to use elsewhere': async () => {
			if (device.platform === 'ios') return;
			await fails(() => AppleAuthentication.signInAsync(), /auth-session/);
			await fails(() => AppleAuthentication.getCredentialStateAsync('x'), /auth-session/);
			AppleAuthentication.addRevokeListener(() => {}).remove();
		}
	};
</script>

<Checks title="apple-authentication" {checks} />
