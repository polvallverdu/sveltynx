<script lang="ts">
	import { Checkbox, View } from '@sveltynx/kit/components';

	let agreed = $state(true);
	let news = $state(false);
</script>

<View class="flex flex-col gap-2 p-4">
	<Checkbox label="I agree" bind:checked={agreed} />
	<Checkbox label="Send me news" bind:checked={news} onchange={(checked) => console.log(checked)} />
	<Checkbox label="Not available" disabled />
</View>
