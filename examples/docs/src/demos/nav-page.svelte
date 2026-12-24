<script lang="ts">
	import { Text } from '@sveltynx/kit/components';
	import { page } from '$app/state';
</script>

<Text class="p-4 text-foreground">{page.url.pathname}</Text>
