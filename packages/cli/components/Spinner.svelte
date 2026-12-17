<!-- Shows that something is loading. -->
<script lang="ts">
	interface Props {
		size?: keyof typeof sizes;
		/** What a screen reader says. */
		'aria-label'?: string;
		class?: string;
	}
	let { size = 'default', 'aria-label': label = 'Loading', class: className = '' }: Props = $props();

	const sizes = { sm: 'h-4 w-4 border-2', default: 'h-6 w-6 border-2', lg: 'h-10 w-10 border-4' };
</script>

<view class="ring rounded-full {sizes[size]} {className}" role="progressbar" aria-label={label}></view>

<style>
	.ring {
		border-style: solid;
		border-color: var(--border);
		border-top-color: var(--primary);
		animation: spin 800ms linear infinite;
	}
	@keyframes spin {
		from {
			transform: rotate(0deg);
		}
		to {
			transform: rotate(360deg);
		}
	}
</style>
