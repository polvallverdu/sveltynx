<script lang="ts">
	import { Image, View } from '@sveltynx/kit/components';
	import logo from '#lib/assets/logo.png';
</script>

<View class="flex flex-col gap-4 p-4">
	<Image src={logo} class="h-16 w-16" mode="aspectFit" />
	<Image src="/favicon.png" class="h-16 w-16" />
</View>
