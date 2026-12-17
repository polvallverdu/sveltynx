<script>
	import { parseDate } from '@internationalized/date';
	import { Calendar } from 'bits-ui';

	/** All days are texts such as `2026-12-17`. `choose` gets one each time another day is chosen. */
	let { title, day, minimum, maximum, choose } = $props();

	let value = $state(parseDate(day));
	const min = minimum ? parseDate(minimum) : undefined;
	const max = maximum ? parseDate(maximum) : undefined;
	const first = Math.min(min?.year ?? 1900, value.year);
	const last = Math.max(max?.year ?? 2100, value.year);
	const years = Array.from({ length: last - first + 1 }, (_, index) => first + index);
</script>

<Calendar.Root
	class="sveltynx-calendar"
	type="single"
	bind:value
	onValueChange={(value) => value && choose(value.toString())}
	minValue={min}
	maxValue={max}
	locale={navigator.language}
	calendarLabel={title}
	weekdayFormat="narrow"
	preventDeselect
	fixedWeeks
>
	{#snippet children({ months, weekdays })}
		<Calendar.Header>
			<Calendar.PrevButton>‹</Calendar.PrevButton>
			<Calendar.MonthSelect monthFormat="long" />
			<Calendar.YearSelect {years} />
			<Calendar.NextButton>›</Calendar.NextButton>
		</Calendar.Header>
		{#each months as month (month.value.toString())}
			<Calendar.Grid>
				<Calendar.GridHead>
					<Calendar.GridRow>
						{#each weekdays as weekday, index (index)}<Calendar.HeadCell>{weekday}</Calendar.HeadCell>{/each}
					</Calendar.GridRow>
				</Calendar.GridHead>
				<Calendar.GridBody>
					{#each month.weeks as week (week[0].toString())}
						<Calendar.GridRow>
							{#each week as date (date.toString())}
								<Calendar.Cell {date} month={month.value}><Calendar.Day /></Calendar.Cell>
							{/each}
						</Calendar.GridRow>
					{/each}
				</Calendar.GridBody>
			</Calendar.Grid>
		{/each}
	{/snippet}
</Calendar.Root>

<style>
	:global(.sveltynx-calendar) {
		margin-top: 16px;
	}
	:global(.sveltynx-calendar header) {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	:global(.sveltynx-calendar select) {
		flex: 1;
		min-width: 0;
		height: 40px;
		border: 0;
		border-radius: 8px;
		background: var(--card, Canvas);
		color: inherit;
		font: inherit;
		font-weight: 500;
	}
	:global(.sveltynx-calendar table) {
		width: 100%;
		margin-top: 8px;
		border-collapse: collapse;
		table-layout: fixed;
	}
	:global(.sveltynx-calendar th) {
		height: 32px;
		color: var(--muted-foreground, inherit);
		font-size: 14px;
		font-weight: 400;
	}
	:global(.sveltynx-calendar td) {
		padding: 1px;
		text-align: center;
	}
	:global(.sveltynx-calendar [data-bits-day]) {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 40px;
		max-width: 100%;
		height: 40px;
		margin: auto;
		border-radius: 50%;
		cursor: pointer;
		user-select: none;
	}
	:global(.sveltynx-calendar [data-bits-day]:hover) {
		background: var(--secondary, rgba(128, 128, 128, 0.2));
	}
	:global(.sveltynx-calendar [data-bits-day]:focus-visible) {
		outline: 2px solid var(--primary, currentColor);
		outline-offset: 1px;
	}
	:global(.sveltynx-calendar [data-bits-day][data-today]) {
		box-shadow: inset 0 0 0 1px var(--primary, currentColor);
	}
	:global(.sveltynx-calendar [data-bits-day][data-selected]) {
		background: var(--primary, Highlight);
		color: var(--primary-foreground, HighlightText);
	}
	:global(.sveltynx-calendar [data-bits-day][data-outside-month]) {
		visibility: hidden;
	}
	:global(.sveltynx-calendar [data-bits-day][data-disabled]) {
		opacity: 0.3;
		cursor: default;
	}
</style>
