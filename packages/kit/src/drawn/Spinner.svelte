<script>
	import '#platform/controls.css';

	let { size = 'default', 'aria-label': label = 'Loading', class: className = '' } = $props();
</script>

<view class="sveltynx-spinner sveltynx-spinner-{size} {className}" role="progressbar" aria-label={label}></view>
