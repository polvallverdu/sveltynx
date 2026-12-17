<script lang="ts">
	import { useKeepAwake } from '@sveltynx/keep-awake';

	// The screen stays on while this component is there.
	useKeepAwake();
</script>

<text>The screen stays on while this is here.</text>
