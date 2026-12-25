import { onNavigate } from "$app/navigation";

export function pageTransitions() {
	onNavigate(({ complete }) => {
		if (!document.startViewTransition) return;
		if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		return new Promise((resolve) => {
			document.startViewTransition(async () => {
				resolve();
				await complete;
			});
		});
	});
}
