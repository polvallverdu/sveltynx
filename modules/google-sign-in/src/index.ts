import { NativeError, nativeModule } from "sveltynx/module";
import type { ConfigureParams, GoogleSigninModule, SignInSilentlyResponse } from "./types.js";

export * from "./types.js";

const google = nativeModule("GoogleSignIn");
let config: ConfigureParams | undefined;

function available() {
	if (google.isAvailable) return google;
	throw new NativeError(
		"ERR_UNAVAILABLE",
		"Google's sign-in is only there in an Android or macOS app. Use @sveltynx/auth-session, or the login of your server",
	);
}

/** The native module leaves out `data` if there is none. */
async function ask(method: string, params?: object): Promise<SignInSilentlyResponse> {
	const module = available();
	if (!config?.webClientId) {
		throw new NativeError(
			"DEVELOPER_ERROR",
			"Call GoogleSignin.configure({ webClientId }) before you sign in",
		);
	}
	const answer = await module.callAsync<object>(method, { ...config, ...params });
	return { data: null, ...answer } as SignInSilentlyResponse;
}

/** Sign in with the Google accounts of the phone. Send the `idToken` to your server, which checks it. */
export const GoogleSignin: GoogleSigninModule = {
	get isAvailable() {
		return google.isAvailable;
	},
	configure(params) {
		config = params;
	},
	hasPlayServices: async ({ showPlayServicesUpdateDialog = true } = {}) =>
		available().callAsync("hasPlayServices", showPlayServicesUpdateDialog),
	signIn: (params) => ask("signIn", params) as ReturnType<GoogleSigninModule["signIn"]>,
	signInSilently: (params) => ask("signInSilently", params),
	signOut: async () => available().callAsync("signOut"),
};
