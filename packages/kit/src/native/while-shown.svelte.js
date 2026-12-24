/**
 * Calls `start` when what reads this now is on a screen, and what that returns when it is not any
 * more. A function that a tap calls is on no screen.
 */
export function whileShown(start) {
	if (!$effect.tracking()) return;
	try {
		$effect.pre(start);
	} catch {
		// In a `$derived` that nothing shows.
	}
}
