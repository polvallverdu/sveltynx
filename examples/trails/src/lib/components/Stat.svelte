<!-- A number with its unit, over what it is. -->
<script lang="ts">
	import type { Measure } from '#lib/format.ts';

	interface Props {
		label: string;
		measure: Measure;
		class?: string;
	}
	let { label, measure, class: className = '' }: Props = $props();
</script>

<view class="flex flex-col {className}">
	<view class="flex flex-row items-baseline gap-1">
		<text class="font-sign text-[32px] leading-none text-foreground">{measure.value}</text>
		<text class="font-sign text-lg leading-none text-muted-foreground">{measure.unit}</text>
	</view>
	<text class="mt-1 text-sm text-muted-foreground">{label}</text>
</view>
