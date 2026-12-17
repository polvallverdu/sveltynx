<script lang="ts">
	import * as KeepAwake from '@sveltynx/keep-awake';
	import { device } from 'sveltynx/device';
	import Checks from '#lib/Checks.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import KeepAwakeProbe from './KeepAwakeProbe.svelte';
	import { equal, fails, later } from '#lib/checks.ts';

	let on = $state(false);
	let probe = $state(false);
	async function toggle() {
		if (on) await KeepAwake.deactivateKeepAwake('button');
		else await KeepAwake.activateKeepAwakeAsync('button');
		on = !on;
		console.info(`CHECK NOTE button keep awake ${on}`);
	}

	const checks = {
		'is available': async () => equal(await KeepAwake.isAvailableAsync(), true),
		'keeps it on with the default tag': async () => {
			await KeepAwake.activateKeepAwakeAsync();
			console.info('CHECK NOTE default tag on');
			await later(2500);
			await KeepAwake.deactivateKeepAwake();
			console.info('CHECK NOTE default tag off');
		},
		'needs every tag to be released': async () => {
			await KeepAwake.activateKeepAwakeAsync('a');
			await KeepAwake.activateKeepAwakeAsync('b');
			await KeepAwake.deactivateKeepAwake('a');
			console.info('CHECK NOTE b only');
			await later(2500);
			await KeepAwake.deactivateKeepAwake('b');
			console.info('CHECK NOTE none');
		},
		'the hook keeps it on while its component is there': async () => {
			probe = true;
			console.info('CHECK NOTE hook on');
			await later(2500);
			probe = false;
			console.info('CHECK NOTE hook off');
			await later(2500);
		},
		'the hook does not release the tag of another': async () => {
			await KeepAwake.activateKeepAwakeAsync('manual');
			probe = true;
			await later(500);
			probe = false;
			console.info('CHECK NOTE manual only');
			await later(2500);
			await KeepAwake.deactivateKeepAwake('manual');
			console.info('CHECK NOTE none again');
		},
		'forgets a tag that was never used': () => KeepAwake.deactivateKeepAwake('never used'),
		'has no event on a phone': async () => {
			if (device.platform === 'web') return;
			await fails(async () => KeepAwake.addListener(() => {}), /not available/);
		}
	};
</script>

<Checks title="keep-awake" {checks}>
	{#if probe}<KeepAwakeProbe />{/if}
	<Button variant="outline" ontap={toggle}>{on ? 'Let it sleep' : 'Keep it awake'}</Button>
</Checks>
