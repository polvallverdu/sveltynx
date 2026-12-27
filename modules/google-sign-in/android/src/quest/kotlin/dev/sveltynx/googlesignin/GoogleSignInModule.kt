package dev.sveltynx.googlesignin

import dev.sveltynx.Module
import dev.sveltynx.ModuleError

/**
 * For Meta Quest, which has no Google Play services, so no Sign in with Google. Each function fails
 * as on a phone without them. `@sveltynx/auth-session` signs in with Google in the browser.
 */
class GoogleSignInModule : Module() {
	override val unavailable = ModuleError(
		"PLAY_SERVICES_NOT_AVAILABLE",
		"Meta Quest has no Google Play services, so the app cannot use Sign in with Google there. Sign in with @sveltynx/auth-session instead",
	)

	init {
		asyncFunction("hasPlayServices") { throw unavailable }
	}
}
