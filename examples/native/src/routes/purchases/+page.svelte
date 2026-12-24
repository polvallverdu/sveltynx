<!-- With REVENUECAT_API_KEY of your own project it checks the offerings and buys; without it, the errors. -->
<script lang="ts">
	import { REVENUECAT_API_KEY } from '$app/env/public';
	import Purchases, {
		LOG_LEVEL,
		PURCHASES_ERROR_CODE,
		type CustomerInfo,
		type PurchasesError,
		type PurchasesPackage
	} from '@sveltynx/purchases';
	import RevenueCatUI from '@sveltynx/purchases-ui';
	import { device } from 'sveltynx/device';
	import { nativeModule } from 'sveltynx/module';
	import { Button, Text } from '@sveltynx/kit/components';
	import Checks from '#lib/Checks.svelte';
	import { equal, fails, waitFor } from '#lib/checks.ts';

	const realKey = REVENUECAT_API_KEY !== '';
	// A key of the right form that RevenueCat does not know.
	const fakeKey = { android: 'goog_sveltynxNotAKey', ios: 'appl_sveltynxNotAKey', web: 'rcb_sveltynxNotAKey' };
	const apiKey = realKey ? REVENUECAT_API_KEY : (fakeKey[device.platform as keyof typeof fakeKey] ?? fakeKey.web);

	let said = $state('');
	let packages = $state<PurchasesPackage[]>([]);
	let active = $state('');
	const echo = nativeModule('Echo');
	const note = (text: string) => {
		said = text;
		const message = `CHECK NOTE purchases: ${text}`;
		console.info(message);
		if (device.platform === 'ios') echo.call('logCheck', message);
	};
	const show = (info: CustomerInfo) => {
		active = Object.keys(info.entitlements.active).join(', ') || 'nothing';
	};
	const describe = (error: unknown) => {
		const { code, readableErrorCode, message } = error as PurchasesError;
		return `${code} ${readableErrorCode}: ${message}`;
	};

	/** RevenueCat says the key is not one of a project. */
	async function failsForKey(body: () => Promise<unknown>) {
		try {
			await body();
		} catch (error) {
			const purchasesError = error as PurchasesError;
			equal(purchasesError.code, PURCHASES_ERROR_CODE.INVALID_CREDENTIALS_ERROR);
			equal(purchasesError.readableErrorCode, device.platform === 'ios' ? 'INVALID_CREDENTIALS' : 'InvalidCredentialsError');
			equal(purchasesError.userCancelled, false);
			equal(typeof purchasesError.userInfo, 'object');
			return;
		}
		throw new Error('it did not fail');
	}

	const logs: string[] = [];
	let updates = 0;
	const listener = (info: CustomerInfo) => {
		updates++;
		show(info);
	};

	const checks = {
		'wants configure first': async () => {
			if (await Purchases.isConfigured()) return note('configured on an earlier visit');
			await fails(() => Purchases.getOfferings(), /configure/i);
		},
		'configures': async () => {
			Purchases.setLogHandler((level, message) => logs.push(`${level} ${message}`));
			await Purchases.setLogLevel(LOG_LEVEL.DEBUG);
			Purchases.configure({
				apiKey,
				// A release build with a Test Store key stops the app, unless it says so.
				dangerousSettings: { forceAllowTestStoreInReleaseBuilds: apiKey.startsWith('test_') }
			} as never);
			equal(await Purchases.isConfigured(), true);
			note(`configured with ${realKey ? 'the key of REVENUECAT_API_KEY' : 'a key that RevenueCat does not know'}`);
		},
		'hears the SDK': () => waitFor('a log of the SDK', () => logs.length > 0),
		'has an anonymous user': async () => {
			const id = await Purchases.getAppUserID();
			equal(id.startsWith('$RCAnonymousID:'), true);
			equal(await Purchases.isAnonymous(), true);
		},
		'adds and removes a listener': () => {
			Purchases.addCustomerInfoUpdateListener(listener);
			equal(Purchases.removeCustomerInfoUpdateListener(listener), true);
			equal(Purchases.removeCustomerInfoUpdateListener(listener), false);
			Purchases.addCustomerInfoUpdateListener(listener);
		},
		'gets the offerings': async () => {
			if (!realKey) return failsForKey(() => Purchases.getOfferings());
			const offerings = await Purchases.getOfferings();
			packages = offerings.current?.availablePackages ?? [];
			note(`offerings: ${Object.keys(offerings.all).join(', ')}; current has ${packages.length} packages`);
			for (const aPackage of packages) {
				equal(typeof aPackage.product.priceString, 'string');
				equal(aPackage.presentedOfferingContext.offeringIdentifier, offerings.current?.identifier);
			}
		},
		'gets the customer': async () => {
			if (!realKey) return failsForKey(() => Purchases.getCustomerInfo());
			const info = await Purchases.getCustomerInfo();
			equal(info.originalAppUserId, await Purchases.getAppUserID());
			equal(typeof info.entitlements.active, 'object');
			show(info);
		},
		'logs in and out': async () => {
			if (!realKey) return failsForKey(() => Purchases.logIn('sveltynx-check'));
			const { customerInfo, created } = await Purchases.logIn('sveltynx-check');
			equal(typeof created, 'boolean');
			equal(customerInfo.originalAppUserId, 'sveltynx-check');
			equal(await Purchases.isAnonymous(), false);
			await Purchases.logOut();
			equal(await Purchases.isAnonymous(), true);
		},
		'asks the store for products': async () => {
			// Without a project the store still answers, with nothing for an id it does not have.
			try {
				const products = await Purchases.getProducts(['dev.sveltynx.modules.pro']);
				note(`products: ${products.map((product) => `${product.identifier} ${product.priceString}`).join(', ') || 'none'}`);
				equal(Array.isArray(products), true);
			} catch (error) {
				note(`products: ${describe(error)}`);
				equal(typeof (error as PurchasesError).readableErrorCode, 'string');
			}
		},
		'knows if the user can pay': async () => {
			const can = await Purchases.canMakePayments();
			note(`can make payments: ${can}`);
			equal(typeof can, 'boolean');
		},
		'knows who can get a trial': async () => {
			const eligibility = await Purchases.checkTrialOrIntroductoryPriceEligibility(['dev.sveltynx.modules.pro']);
			equal(typeof eligibility['dev.sveltynx.modules.pro']?.status, 'number');
		},
		'keeps attributes': async () => {
			await Purchases.setAttributes({ plan: 'check', removed: null });
			await Purchases.setDisplayName('Sveltynx check');
			await Purchases.setEmail(null);
		},
		'has no Google Play option on iOS': async () => {
			if (device.platform === 'android') return;
			await fails(
				() => Purchases.purchaseSubscriptionOption({ id: 'a', productId: 'b' } as never),
				/not supported|platform/i
			);
		}
	};

	async function act(what: string, body: () => Promise<unknown>) {
		try {
			const value = await body();
			note(value === undefined ? `${what}: done` : `${what}: ${JSON.stringify(value).slice(0, 200)}`);
		} catch (error) {
			note(`${what} failed: ${describe(error)}`);
		}
	}
</script>

<Checks title="purchases" {checks}>
	<Text class="text-foreground">{said}</Text>
	<Text class="text-muted-foreground">Active: {active || 'not known yet'}. Updates: {updates}</Text>
	{#each packages as aPackage (aPackage.identifier)}
		<Button
			ontap={() =>
				act(`bought ${aPackage.identifier}`, async () => {
					const { customerInfo } = await Purchases.purchasePackage(aPackage);
					show(customerInfo);
					return Object.keys(customerInfo.entitlements.active);
				})}
		>
			Buy {aPackage.product.title}, {aPackage.product.priceString}
		</Button>
	{/each}
	<Button variant="outline" ontap={() => act('restored', () => Purchases.restorePurchases().then(show))}>Restore purchases</Button>
	<Button variant="outline" ontap={() => act('paywall', () => RevenueCatUI.presentPaywall())}>Show the paywall</Button>
	<Button variant="outline" ontap={() => act('customer center', () => RevenueCatUI.presentCustomerCenter())}>
		Manage the subscription
	</Button>
</Checks>
