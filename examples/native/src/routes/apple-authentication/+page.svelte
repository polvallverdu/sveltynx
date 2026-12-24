<script lang="ts">
	import * as AppleAuthentication from '@sveltynx/apple-authentication';
	import { device } from 'sveltynx/device';
	import { Button, Text } from '@sveltynx/kit/components';
	import Checks from '#lib/Checks.svelte';
	import { equal, fails } from '#lib/checks.ts';

	let message = $state('');
	async function signIn() {
		try {
			await AppleAuthentication.signInAsync();
			message = 'success';
		} catch (error) {
			message = error instanceof Error && 'code' in error ? String(error.code) : String(error);
		}
		console.info(`CHECK NOTE apple-authentication: ${message}`);
	}

	const checks = {
		'says if it is there': async () => {
			equal(await AppleAuthentication.isAvailableAsync(), device.platform === 'ios');
		},
		'looks up an unknown Apple user': async () => {
			if (device.platform !== 'ios') return;
			equal(await AppleAuthentication.getCredentialStateAsync('unknown-user'), AppleAuthentication.AppleAuthenticationCredentialState.NOT_FOUND);
		},
		'formats a full name': () => {
			if (device.platform !== 'ios') return;
			const name = {
				namePrefix: null, givenName: 'Ana', middleName: null, familyName: 'Garcia',
				nameSuffix: null, nickname: null
			};
			equal(AppleAuthentication.formatFullName(name, 'medium').includes('Garcia'), true);
			equal(AppleAuthentication.formatFullName(name, 'abbreviated').includes('A'), true);
			AppleAuthentication.addRevokeListener(() => {}).remove();
		},
		'says what to use elsewhere': async () => {
			if (device.platform === 'ios') return;
			await fails(() => AppleAuthentication.signInAsync(), /auth-session/);
			await fails(() => AppleAuthentication.getCredentialStateAsync('x'), /auth-session/);
			AppleAuthentication.addRevokeListener(() => {}).remove();
		}
	};
</script>

<Checks title="apple-authentication" {checks}>
	{#if device.platform === 'ios'}
		<Button ontap={signIn}>Sign in with Apple</Button>
		<Text>{message}</Text>
	{/if}
</Checks>
