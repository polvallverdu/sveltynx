<script lang="ts">
	import * as compose from '@sveltynx/kit/jetpack-compose';
	import { background, fillMaxWidth, height, padding, shapes } from '@sveltynx/kit/jetpack-compose/modifiers';

	// More of Material 3 than the page above shows, each drawn by Compose.
	const sizes = ['Small', 'Medium', 'Large'];
	const fruits = [
		{ value: 'apple', label: 'Apple' },
		{ value: 'pear', label: 'Pear' },
		{ value: 'plum', label: 'Plum' }
	];
	const colors = ['primaryContainer', 'secondaryContainer', 'tertiaryContainer', 'surfaceVariant'] as const;

	let said = $state('Nothing yet');
	let asks = $state(false);
	let sheet = $state(false);
	let picksDay = $state(false);
	let picksTime = $state(false);
	let day = $state<number>();
	let hour = $state(9);
	let minute = $state(30);
	let size = $state('Medium');
	let filters = $state<string[]>(['Unread']);
	let tags = $state(['Svelte', 'Lynx', 'Compose']);
	let plan = $state('free');
	let fruit = $state('pear');
	let page = $state(0);
	let refreshing = $state(false);

	const toggle = (name: string) =>
		(filters = filters.includes(name) ? filters.filter((each) => each !== name) : [...filters, name]);

	function refresh() {
		refreshing = true;
		setTimeout(() => (refreshing = false), 1200);
	}
</script>

<compose.Host>
	<compose.Column verticalArrangement={{ spacedBy: 12 }} modifiers={[fillMaxWidth()]}>
		<compose.Text style="titleMedium">Dialogs and sheets</compose.Text>
		<compose.FlowRow horizontalArrangement={{ spacedBy: 8 }}>
			<compose.FilledTonalButton label="Alert" onClick={() => (asks = true)} />
			<compose.FilledTonalButton label="Bottom sheet" onClick={() => (sheet = true)} />
			<compose.FilledTonalButton label="Pick a day" onClick={() => (picksDay = true)} />
			<compose.FilledTonalButton label="Pick a time" onClick={() => (picksTime = true)} />
		</compose.FlowRow>
		<compose.Text style="bodyMedium" color="onSurfaceVariant">
			{said}{day ? ` · ${new Date(day).toDateString()}` : ''} · {String(hour).padStart(2, '0')}:{String(minute).padStart(2, '0')}
		</compose.Text>

		<compose.Text style="titleMedium">Chips</compose.Text>
		<compose.FlowRow horizontalArrangement={{ spacedBy: 8 }}>
			<compose.AssistChip label="Assist" name="star" onClick={() => (said = 'Assist chip')} />
			<compose.SuggestionChip label="Suggestion" onClick={() => (said = 'Suggestion chip')} />
			{#each ['Unread', 'Starred'] as name (name)}
				<compose.FilterChip
					label={name}
					selected={filters.includes(name)}
					name={filters.includes(name) ? 'check' : undefined}
					onClick={() => toggle(name)}
				/>
			{/each}
			{#each tags as tag (tag)}
				<compose.InputChip label={tag} onDismiss={() => (tags = tags.filter((each) => each !== tag))} />
			{/each}
		</compose.FlowRow>

		<compose.Text style="titleMedium">Choosing</compose.Text>
		<compose.SingleChoiceSegmentedButtonRow modifiers={[fillMaxWidth()]}>
			{#each sizes as each (each)}
				<compose.SegmentedButton label={each} selected={size === each} onClick={() => (size = each)} />
			{/each}
		</compose.SingleChoiceSegmentedButtonRow>
		<compose.RadioButton label="Free" selected={plan === 'free'} onClick={() => (plan = 'free')} />
		<compose.RadioButton label="Pro" selected={plan === 'pro'} onClick={() => (plan = 'pro')} />
		<compose.ExposedDropdownMenuBox label="Fruit" options={fruits} bind:value={fruit} />

		<compose.Text style="titleMedium">Lists</compose.Text>
		<compose.ListItem
			headline="Notifications"
			supporting="Sounds and badges"
			name="notifications"
			onClick={() => (said = 'Notifications')}
		>
			<compose.BadgedBox placement="trailing" badge="3">
				<compose.Icon name="info" />
			</compose.BadgedBox>
		</compose.ListItem>
		<compose.ListItem headline="Account" overline="Signed in" name="person" trailing="Edit" />
		<compose.PullToRefreshBox isRefreshing={refreshing} onRefresh={refresh} modifiers={[fillMaxWidth(), height(168)]}>
			<compose.LazyColumn modifiers={[fillMaxWidth()]}>
				{#each Array.from({ length: 30 }, (_, index) => index + 1) as row (row)}
					<compose.ListItem headline={`Row ${row}`} supporting="Pull down to refresh" />
				{/each}
			</compose.LazyColumn>
		</compose.PullToRefreshBox>

		<compose.Text style="titleMedium">Paging</compose.Text>
		<compose.HorizontalPager bind:currentPage={page} modifiers={[fillMaxWidth()]}>
			{#each colors as color, index (color)}
				<compose.Box
					contentAlignment="center"
					modifiers={[fillMaxWidth(), height(96), background(color, shapes.roundedCorner(20))]}
				>
					<compose.Text style="titleLarge">Page {index + 1}</compose.Text>
				</compose.Box>
			{/each}
		</compose.HorizontalPager>
		<compose.Text style="bodyMedium" color="onSurfaceVariant">Page {page + 1} of {colors.length}</compose.Text>
		<compose.Carousel preferredItemWidth={160} modifiers={[fillMaxWidth(), height(120)]}>
			{#each [...colors, ...colors] as color, index (index)}
				<compose.Box contentAlignment="center" modifiers={[fillMaxWidth(), height(120), background(color)]}>
					<compose.Text style="titleMedium">{index + 1}</compose.Text>
				</compose.Box>
			{/each}
		</compose.Carousel>

		<compose.Text style="titleMedium">The rest</compose.Text>
		<compose.Row horizontalArrangement={{ spacedBy: 16 }} verticalAlignment="center">
			<compose.SmallFloatingActionButton name="edit" contentDescription="Edit" onClick={() => (said = 'Small')} />
			<compose.ExtendedFloatingActionButton label="Compose" name="edit" onClick={() => (said = 'Extended')} />
			<compose.Tooltip text="Long press shows this">
				<compose.IconButton name="info" contentDescription="About" />
			</compose.Tooltip>
		</compose.Row>
		<compose.Snackbar message="Note archived" actionLabel="Undo" onAction={() => (said = 'Undone')} />

		<compose.AlertDialog
			bind:visible={asks}
			title="Delete this note?"
			text="It cannot be brought back."
			name="warning"
			confirmButtonText="Delete"
			dismissButtonText="Cancel"
			onConfirm={() => {
				said = 'Deleted';
				asks = false;
			}}
			onDismiss={() => {
				said = 'Kept';
				asks = false;
			}}
		/>
		<compose.ModalBottomSheet bind:visible={sheet}>
			<compose.Column verticalArrangement={{ spacedBy: 12 }} modifiers={[fillMaxWidth(), padding(24)]}>
				<compose.Text style="titleLarge">A bottom sheet</compose.Text>
				<compose.Text color="onSurfaceVariant">Drag it down, or tap outside it.</compose.Text>
				<compose.Button label="Close" onClick={() => (sheet = false)} modifiers={[fillMaxWidth()]} />
			</compose.Column>
		</compose.ModalBottomSheet>
		<compose.BasicAlertDialog bind:visible={picksTime}>
			<compose.TimePicker bind:hour bind:minute />
			<compose.TextButton label="Done" onClick={() => (picksTime = false)} />
		</compose.BasicAlertDialog>
		<compose.DatePickerDialog bind:visible={picksDay} bind:value={day} />
	</compose.Column>
</compose.Host>
