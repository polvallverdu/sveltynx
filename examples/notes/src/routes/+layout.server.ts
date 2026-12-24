import { hasGitHub } from "#lib/server/auth.ts";
import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = ({ locals: { user } }) => ({
	user: user && {
		id: user.id,
		name: user.name,
		email: user.email,
		isGuest: user.isAnonymous ?? false,
	},
	hasGitHub,
});
