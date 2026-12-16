<script lang="ts">
	import * as LocalAuthentication from '@sveltynx/local-authentication';
	import Checks from '#lib/Checks.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import { equal, fails } from '#lib/checks.ts';

	const { SecurityLevel } = LocalAuthentication;
	let answer = $state('');

	async function ask(options?: LocalAuthentication.LocalAuthenticationOptions) {
		answer = JSON.stringify(await LocalAuthentication.authenticateAsync(options));
		console.info(`CHECK NOTE answer ${answer}`);
	}

	const checks = {
		'knows the hardware': async () => {
			const has = await LocalAuthentication.hasHardwareAsync();
			const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
			equal(has, types.length > 0);
			console.info(`CHECK NOTE types ${JSON.stringify(types)}`);
		},
		'says what is set up': async () => {
			const level = await LocalAuthentication.getEnrolledLevelAsync();
			equal(await LocalAuthentication.isEnrolledAsync(), level >= SecurityLevel.BIOMETRIC_WEAK);
			console.info(`CHECK NOTE level ${level}`);
		},
		'needs a message': () =>
			fails(() => LocalAuthentication.authenticateAsync({ promptMessage: '' }), /non-empty/),
		'answers without a lock on the phone': async () => {
			if ((await LocalAuthentication.getEnrolledLevelAsync()) !== SecurityLevel.NONE) return;
			const result = await LocalAuthentication.authenticateAsync();
			equal(result.success, false);
			equal('error' in result && result.error, 'not_enrolled');
		},
		'asks once at a time, and can be canceled': async () => {
			if ((await LocalAuthentication.getEnrolledLevelAsync()) === SecurityLevel.NONE) return;
			const first = LocalAuthentication.authenticateAsync();
			const second = await LocalAuthentication.authenticateAsync();
			equal('error' in second && second.error, 'app_cancel');
			await new Promise((resolve) => setTimeout(resolve, 1000));
			await LocalAuthentication.cancelAuthenticate();
			equal(await first, { success: false, error: 'user_cancel' });
		}
	};
</script>

<Checks title="local-authentication" {checks}>
	<Button ontap={() => ask({ promptMessage: 'Open the safe' })}>Ask</Button>
	<Button
		variant="outline"
		ontap={() => ask({ promptMessage: 'Finger only', disableDeviceFallback: true, cancelLabel: 'Not now' })}
	>
		Ask without the code
	</Button>
	<text class="text-foreground">{answer}</text>
</Checks>
