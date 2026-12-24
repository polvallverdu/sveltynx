<script lang="ts">
	import { Shape, View } from '@sveltynx/kit/components';

	const heights = [12, 20, 16, 30, 26, 34, 18];
	const line = heights.map((y, x) => `${x ? 'L' : 'M'}${x * 10} ${40 - y}`).join('');
</script>

<View class="relative m-4 h-24">
	<Shape viewBox="0 0 60 40" path="{line}L60 40L0 40Z" fill class="absolute inset-0 h-full w-full text-secondary" />
	<Shape viewBox="0 0 60 40" path={line} class="absolute inset-0 h-full w-full text-primary" />
</View>
