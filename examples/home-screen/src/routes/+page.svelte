<script lang="ts">
	import * as AppIcons from '@sveltynx/alternate-app-icons';
	import * as QuickActions from '@sveltynx/quick-actions';
	import { device } from 'sveltynx/device';
	import { equal, fails } from '#lib/checks.ts';
	import { Button, Text, View } from '@sveltynx/kit/components';
	import Checks from '#lib/Checks.svelte';

	const isIos = device.platform === 'ios';
	const isWeb = device.platform === 'web';
	const last = new QuickActions.QuickAction();
	let said = $state('');
	let icon = $state<string | null>(null);
	const note = (text: string) => {
		said = text;
		console.info(`CHECK NOTE ${text}`);
	};
	const showIcon = () => {
		if (!isWeb) icon = AppIcons.getAppIconName();
	};

	/** The app's own actions, in place of those of sveltynx.config.js. */
	const dynamic: QuickActions.Action[] = [
		{ id: 'recent', title: 'Recent', subtitle: 'The last note', icon: 'dot', params: { href: '/search', from: 'dynamic', n: 3, ok: true } },
		{ id: 'write', title: 'Write', icon: isIos ? 'symbol:square.and.pencil' : 'add_note', params: { href: '/new', from: 'dynamic' } }
	];

	const checks = {
		'knows how many actions fit': () => {
			note(`maxCount ${QuickActions.maxCount}`);
			if (isWeb) return equal(QuickActions.maxCount, undefined);
			if (isIos) return equal(QuickActions.maxCount, 4);
			if (!(QuickActions.maxCount! >= 4)) throw new Error(`maxCount ${QuickActions.maxCount}`);
		},
		'has a menu on its icon': async () => equal(await QuickActions.isSupported(), !isWeb),
		'sets its own actions': async () => {
			await QuickActions.setItems(dynamic);
		},
		'refuses an action without a title': () =>
			fails(() => QuickActions.setItems([{ id: 'x' } as QuickActions.Action]), /an id and a title/),
		'knows whether a shortcut can be pinned': async () => {
			const can = await QuickActions.isPinShortcutSupportedAsync();
			note(`pinning ${can}`);
			if (isIos || isWeb) {
				equal(can, false);
				await fails(() => QuickActions.requestPinShortcutAsync(dynamic[0]), /ERR_UNAVAILABLE|home screen/);
			} else equal(can, true);
		},
		'knows which icon is on': () => {
			if (isWeb) {
				equal(AppIcons.supportsAlternateIcons, false);
				return fails(() => AppIcons.getAppIconName(), /not available/);
			}
			equal(AppIcons.supportsAlternateIcons, true);
			showIcon();
			note(`icon ${icon}`);
			if (![null, 'Night', 'Mint'].includes(icon)) throw new Error(`icon ${icon}`);
		},
		'refuses an icon it does not have': () =>
			fails(() => AppIcons.setAlternateAppIcon('Nope'), isWeb ? /not available/ : /"Nope"|could not be changed/)
	};

	async function choose(name: string | null) {
		try {
			note(`icon set to ${await AppIcons.setAlternateAppIcon(name)}`);
		} catch (error) {
			note(`icon failed: ${error}`);
		}
		showIcon();
	}
</script>

<Checks title="home-screen" {checks}>
	<Text class="text-foreground">Last action: {last.current ? `${last.current.id} ${JSON.stringify(last.current.params)}` : 'none'}</Text>
	<Text class="text-foreground">Icon: {icon ?? 'Default'}</Text>
	<View class="flex flex-row flex-wrap gap-2">
		<Button variant="outline" ontap={() => choose('Night')}>Night icon</Button>
		<Button variant="outline" ontap={() => choose('Mint')}>Mint icon</Button>
		<Button variant="outline" ontap={() => choose(null)}>Own icon</Button>
	</View>
	<View class="flex flex-row flex-wrap gap-2">
		<Button
			variant="outline"
			ontap={() =>
				QuickActions.requestPinShortcutAsync({ id: 'pinned-search', title: 'Find', icon: 'find', params: { href: '/search', from: 'pinned' } }).then(
					(asked) => note(`pin asked ${asked}`),
					(error) => note(`pin failed: ${error}`)
				)}
		>
			Pin “Find”
		</Button>
		<Button variant="outline" ontap={() => QuickActions.setItems([]).then(() => note('actions cleared'))}>Clear actions</Button>
		<Button variant="outline" ontap={() => QuickActions.setItems(dynamic).then(() => note('actions set'))}>Set actions</Button>
	</View>
	<Text class="text-foreground">{said}</Text>
</Checks>
