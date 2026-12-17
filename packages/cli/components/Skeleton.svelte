<!-- A gray shape that stands where something is still loading. Give it a size with `class`. -->
<script lang="ts">
	interface Props {
		class?: string;
	}
	let { class: className = '' }: Props = $props();
</script>

<!-- Your own rounded class replaces the default one. -->
<view class="pulse bg-input {className.includes('rounded') ? '' : 'rounded-md'} {className}" aria-hidden="true"></view>

<style>
	.pulse {
		animation: pulse 1500ms ease-in-out infinite;
	}
	@keyframes pulse {
		0%,
		100% {
			opacity: 1;
		}
		50% {
			opacity: 0.4;
		}
	}
</style>
