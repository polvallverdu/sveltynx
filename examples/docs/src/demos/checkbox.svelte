<script lang="ts">
	import Checkbox from '#lib/components/ui/Checkbox.svelte';

	let agreed = $state(true);
	let news = $state(false);
</script>

<view class="flex flex-col gap-2 p-4">
	<Checkbox label="I agree" bind:checked={agreed} />
	<Checkbox label="Send me news" bind:checked={news} onchange={(checked) => console.log(checked)} />
	<Checkbox label="Not available" disabled />
</view>
