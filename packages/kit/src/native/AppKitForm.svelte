<script>
	import { available } from './appkit-context.js';

	// A grouped form, as SwiftUI's `Form` with `.formStyle(.grouped)` and System Settings draw it:
	// `Section`s of rows with the label on the left and the control on the trailing edge.
	let { children, class: className = '', style = '' } = $props();
	if (!available) throw new Error('Form from @sveltynx/kit/app-kit needs the macOS desktop host.');
</script>

<view class={className} style="display: flex; flex-direction: column; gap: 18px; align-self: stretch; {style}">
	{@render children?.()}
</view>
