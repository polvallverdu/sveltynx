<script lang="ts">
	import { Text } from '@sveltynx/kit/components';
	import { useKeepAwake } from '@sveltynx/keep-awake';

	// The screen stays on while this component is there.
	useKeepAwake();
</script>

<Text>The screen stays on while this is here.</Text>
