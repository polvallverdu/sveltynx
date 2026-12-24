<script lang="ts">
	import { Text } from '@sveltynx/kit/components';
	import { CalendarIdentifier, getCalendars, getLocales, Weekday } from '@sveltynx/localization';
	import { device } from 'sveltynx/device';
	import Checks from '#lib/Checks.svelte';
	import { equal } from '#lib/checks.ts';

	const [locale, calendar] = $derived([getLocales()[0], getCalendars()[0]]);
	$effect(() => {
		console.info(`CHECK NOTE settings: ${JSON.stringify({ locales: getLocales(), calendar })}`);
	});

	const isWeb = device.platform === 'web';
	const checks = {
		'tells the languages': () => {
			for (const { languageTag, languageCode, regionCode } of getLocales()) {
				equal(languageTag.toLowerCase().startsWith(String(languageCode)), true);
				equal(isWeb || /^([A-Z]{2}|\d{3})$/.test(String(regionCode)), true);
				// What it gives is what `Intl` takes.
				equal(Intl.getCanonicalLocales(languageTag).length, 1);
			}
		},
		'tells what is usual there': () => {
			equal([isWeb, /^[A-Z]{3}$/.test(String(locale.currencyCode))].includes(true), true);
			equal(isWeb, locale.measurementSystem === null);
			equal(['ltr', 'rtl'].includes(locale.textDirection), true);
			equal(locale.decimalSeparator?.length, 1);
		},
		'tells the calendar': () => {
			equal(Object.values(CalendarIdentifier).includes(calendar.calendar as never), true);
			equal(calendar.firstWeekday === null || calendar.firstWeekday in Weekday, true);
			equal(typeof calendar.uses24hourClock, 'boolean');
			equal(calendar.timeZone, new Intl.DateTimeFormat().resolvedOptions().timeZone);
		},
		'gives Intl the same language': () => {
			equal(new Intl.NumberFormat().resolvedOptions().locale.split('-')[0], locale.languageCode);
			const { decimalSeparator } = locale;
			// On an iPhone the separators are a setting of their own.
			if (device.platform !== 'ios') equal(new Intl.NumberFormat().format(1.5).includes(String(decimalSeparator)), true);
		}
	};
</script>

<Checks title="localization" {checks}>
	<Text class="text-muted-foreground">Change the phone's language, clock or time zone. This follows:</Text>
	{#each Object.entries({ ...locale, ...calendar }) as [name, value] (name)}<Text>{name}: {value ?? '–'}</Text>{/each}
</Checks>
