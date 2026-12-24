<!-- A page that a quick action opens. It says which action did. -->
<script lang="ts">
	import { Text } from '@sveltynx/kit/components';
	import { QuickAction } from '@sveltynx/quick-actions';
	import Checks from './Checks.svelte';
	import { equal } from './checks';

	let { title, href }: { title: string; href: string } = $props();
	const action = new QuickAction();
	const checks = {
		'an action with this page opened it': () => equal(action.current?.params?.href, href)
	};
</script>

<Checks {title} {checks} back="/">
	<Text class="text-foreground">Opened by: {action.current ? `${action.current.id} ${JSON.stringify(action.current.params)}` : 'no action'}</Text>
</Checks>
