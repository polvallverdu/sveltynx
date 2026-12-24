<script lang="ts">
	import { device } from 'sveltynx/device';
	import Checks from '#lib/Checks.svelte';
	import { equal, fails } from '#lib/checks.ts';

	const date = new Date(Date.UTC(2026, 11, 17, 15, 4, 5));
	const euros = { style: 'currency', currency: 'EUR' } as const;
	const utc = { timeZone: 'UTC' };
	/** Spaces that do not break a line are easy to get wrong in a test, and not the question here. */
	const plain = (text: string) => text.replace(/[   ]/g, ' ');
	const number = (locale: string, options: Intl.NumberFormatOptions, value: number | bigint) =>
		plain(new Intl.NumberFormat(locale, options).format(value));
	const day = (locale: string, options: Intl.DateTimeFormatOptions, value = date) =>
		plain(new Intl.DateTimeFormat(locale, { ...utc, ...options }).format(value));

	function measure(name: string, body: (row: number) => unknown) {
		const start = performance.now();
		for (let row = 0; row < 1000; row++) body(row);
		console.info(`CHECK NOTE 1,000 ${name}: ${(performance.now() - start).toFixed(1)} ms`);
	}

	const checks = {
		'writes numbers': () => {
			equal(number('de-DE', {}, 1234567.891), '1.234.567,891');
			equal(number('en-IN', {}, 1234567), '12,34,567');
			equal(number('es', {}, 1234), '1234');
			equal(number('ar-EG', {}, 12.5), '١٢٫٥');
			equal(number('en', {}, 12345678901234567890n), '12,345,678,901,234,567,890');
			equal(number('en', {}, NaN), 'NaN');
			equal(number('en', {}, -0), '-0');
		},
		'writes money': () => {
			equal(number('de-DE', euros, 1234.5), '1.234,50 €');
			equal(number('en-US', euros, -1234.5), '-€1,234.50');
			equal(number('ja-JP', { style: 'currency', currency: 'JPY' }, 1234.5).replace('￥', '¥'), '¥1,235');
			equal(number('en-CA', { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol' }, 1), '$1.00');
			equal(number('en-US', { ...euros, currencyDisplay: 'name' }, 1), '1.00 euros');
			equal(number('en-US', { ...euros, currencySign: 'accounting' }, -1), '(€1.00)');
			equal(number('en-US', { ...euros, notation: 'compact' }, 1250000), '€1.3M');
		},
		'writes units and short numbers': () => {
			equal(number('fr', { style: 'percent' }, 0.256), '26 %');
			equal(number('en', { style: 'unit', unit: 'kilometer-per-hour' }, 90), '90 km/h');
			equal(number('de', { style: 'unit', unit: 'liter', unitDisplay: 'long' }, 2), '2 Liter');
			equal(number('en', { notation: 'compact' }, 1234), '1.2K');
			equal(number('de', { notation: 'compact', compactDisplay: 'long' }, 2000000), '2 Millionen');
			equal(number('en', { maximumSignificantDigits: 2 }, 1250), '1,300');
			equal(number('en', { signDisplay: 'exceptZero' }, 0), '0');
			equal(number('en', { signDisplay: 'exceptZero' }, 3), '+3');
		},
		'writes dates': () => {
			equal(day('de-DE', {}), '17.12.2026');
			equal(day('en-US', { dateStyle: 'long' }), 'December 17, 2026');
			equal(day('es', { weekday: 'long', day: 'numeric', month: 'long' }), 'jueves, 17 de diciembre');
			equal(day('en-US', { timeStyle: 'short' }), '3:04 PM');
			equal(day('en-US', { timeStyle: 'short', hour12: false }), '15:04');
			equal(day('de-DE', { hour: 'numeric', minute: 'numeric', hour12: true }), '3:04 PM');
			equal(day('en-US', { timeStyle: 'short', timeZone: 'Asia/Tokyo' }), '12:04 AM');
			console.info(`CHECK NOTE th-TH: ${new Intl.DateTimeFormat('th-TH').resolvedOptions().calendar} ${day('th-TH', { year: 'numeric' })}`);
			const buddhist = new Intl.DateTimeFormat('th-TH-u-ca-buddhist', { ...utc, year: 'numeric' });
			equal(buddhist.resolvedOptions().calendar, 'buddhist');
			equal(buddhist.formatToParts(date).find(({ type }) => type === 'year')?.value, '2569');
			equal(day('en', {}, new Date(Date.UTC(1500, 0, 1))), '1/1/1500');
		},
		'tells the parts': () => {
			const types = (parts: { type: string }[]) => parts.map(({ type }) => type).join(' ');
			const money = new Intl.NumberFormat('en-US', euros).formatToParts(-1234.5);
			equal(types(money), 'minusSign currency integer group integer decimal fraction');
			const time = new Intl.DateTimeFormat('en-US', { ...utc, hour: 'numeric', minute: 'numeric' }).formatToParts(date);
			equal(types(time), 'hour literal minute literal dayPeriod');
		},
		'writes ranges': () => {
			const days = new Intl.DateTimeFormat('en-US', { ...utc, month: 'short', day: 'numeric' });
			equal(plain(days.formatRange(date, new Date(+date + 2 * 864e5))), 'Dec 17 – 19');
		},
		'knows words': () => {
			const plural = (locale: string, count: number, options?: Intl.PluralRulesOptions) =>
				new Intl.PluralRules(locale, options).select(count);
			equal([1, 2, 5].map((count) => plural('pl', count)), ['one', 'few', 'many']);
			equal(plural('en', 22, { type: 'ordinal' }), 'two');
			equal(plural('en', 1, { minimumFractionDigits: 1 }), 'other');
			const ago = new Intl.RelativeTimeFormat('de', { numeric: 'auto' });
			equal([ago.format(-1, 'day'), ago.format(3, 'weeks')], ['gestern', 'in 3 Wochen']);
			equal(new Intl.ListFormat('es').format(['Juan', 'Ana', 'Isabel']), 'Juan, Ana e Isabel');
			equal(new Intl.ListFormat('en', { type: 'disjunction' }).format(['a', 'b']), 'a or b');
			equal(new Intl.DisplayNames('de', { type: 'language' }).of('es'), 'Spanisch');
			equal(new Intl.DisplayNames('es', { type: 'region' }).of('DE'), 'Alemania');
		},
		'sorts': () => {
			const sort = (locale: string, options?: Intl.CollatorOptions) =>
				['z', 'ä', 'a', 'Z', 'a10', 'a9'].sort(new Intl.Collator(locale, options).compare).join(' ');
			equal(sort('de', { numeric: true }), 'a ä a9 a10 z Z');
			equal(sort('sv'), 'a a10 a9 z Z ä');
			equal(new Intl.Collator('en', { sensitivity: 'base' }).compare('É', 'e'), 0);
		},
		'works through the methods of values': () => {
			equal(plain((1234.5).toLocaleString('de-DE', euros)), '1.234,50 €');
			equal(date.toLocaleDateString('de-DE', { ...utc, month: 'long' }), 'Dezember');
			equal(date.toLocaleTimeString('de-DE', utc), '15:04:05');
			equal(date.toLocaleString('de-DE', utc), '17.12.2026, 15:04:05');
			equal(['z', 'ä', 'a'].sort((a, b) => a.localeCompare(b, 'de')), ['a', 'ä', 'z']);
		},
		'takes a language tag apart': () => {
			const locale = new Intl.Locale('zh-hant-tw');
			equal([locale.baseName, locale.script, locale.region], ['zh-Hant-TW', 'Hant', 'TW']);
			equal(String(new Intl.Locale('ar').maximize()), 'ar-Arab-EG');
		},
		'refuses what is wrong': async () => {
			await fails(() => new Intl.NumberFormat('de_DE'), /RangeError/);
			await fails(() => new Intl.NumberFormat('en', { style: 'currency' }), /TypeError/);
			await fails(() => new Intl.DateTimeFormat('en', { timeZone: 'Mars/Base' }), /RangeError/);
			await fails(() => new Intl.DateTimeFormat('en').format(NaN), /RangeError/);
			if (device.platform !== 'android') return;
			await fails(() => new Intl.NumberFormat('en', { roundingIncrement: 5 } as never), /does not work on Android/);
		},
		'is quick enough for a list': () => {
			const format = new Intl.NumberFormat('de-DE', euros);
			measure('numbers', (row) => format.format(row + 0.5));
			measure('numbers with a new formatter each', (row) => new Intl.NumberFormat('de-DE', euros).format(row + 0.5));
			const days = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium' });
			measure('dates', (row) => days.format(row * 864e5));
			measure('numbers by toLocaleString', (row) => (row + 0.5).toLocaleString('de-DE', euros));
			const names = Array.from({ length: 1000 }, (_, row) => `Straße ${(row * 7919) % 1000}`);
			const { compare } = new Intl.Collator('de');
			const start = performance.now();
			names.sort(compare);
			console.info(`CHECK NOTE sorting 1,000 texts: ${(performance.now() - start).toFixed(1)} ms`);
		}
	};
</script>

<Checks title="intl" {checks} />
