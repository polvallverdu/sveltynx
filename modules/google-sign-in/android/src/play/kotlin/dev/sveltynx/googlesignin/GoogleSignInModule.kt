package dev.sveltynx.googlesignin

import android.util.Base64
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CredentialOption
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.ClearCredentialException
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.GetCredentialInterruptedException
import androidx.credentials.exceptions.GetCredentialProviderConfigurationException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import kotlinx.coroutines.Dispatchers
import org.json.JSONObject

private const val NO_PLAY_SERVICES = "PLAY_SERVICES_NOT_AVAILABLE"

class GoogleSignInModule : Module() {
	private val credentials by lazy { CredentialManager.create(context) }

	init {
		asyncFunction("hasPlayServices", Dispatchers.Main) { args ->
			val google = GoogleApiAvailability.getInstance()
			val status = google.isGooglePlayServicesAvailable(context)
			if (status == ConnectionResult.SUCCESS) return@asyncFunction true
			if (args.boolean(0) && google.isUserResolvableError(status)) google.getErrorDialog(activity, status, 0)?.show()
			throw ModuleError(NO_PLAY_SERVICES, "Google Play services: ${google.getErrorString(status)}")
		}

		asyncFunction("signIn", Dispatchers.Main) { args ->
			val options = args.options(0)
			val google = GetSignInWithGoogleOption.Builder(options.string("webClientId"))
			options.stringOrNull("nonce")?.let(google::setNonce)
			options.stringOrNull("hostedDomain")?.let(google::setHostedDomainFilter)
			try {
				ask(google.build())
			} catch (error: NoCredentialException) {
				throw ModuleError(
					"SIGN_IN_REQUIRED",
					"The phone has no Google account to sign in with, or Google does not know this app",
					error,
				)
			}
		}

		asyncFunction("signInSilently", Dispatchers.Main) { args ->
			val options = args.options(0)
			val google = GetGoogleIdOption.Builder()
				.setServerClientId(options.string("webClientId"))
				.setFilterByAuthorizedAccounts(true)
				.setAutoSelectEnabled(true)
			options.stringOrNull("nonce")?.let(google::setNonce)
			try {
				ask(google.build())
			} catch (_: NoCredentialException) {
				mapOf("type" to "noSavedCredentialFound")
			}
		}

		asyncFunction("signOut", Dispatchers.Main) {
			try {
				credentials.clearCredentialState(ClearCredentialStateRequest())
			} catch (error: ClearCredentialException) {
				throw ModuleError("ERR_GOOGLE_SIGN_IN", error.message ?: error.type, error)
			}
		}
	}

	private suspend fun ask(option: CredentialOption): Map<String, Any?> {
		val credential = try {
			credentials.getCredential(activity, GetCredentialRequest(listOf(option))).credential
		} catch (error: NoCredentialException) {
			throw error
		} catch (error: GetCredentialException) {
			val message = error.message.orEmpty()
			// Google says that the user canceled, though the project of the app is what is wrong.
			if ("reauth failed" in message || "28444" in message || "Developer console" in message) throw ModuleError(
				"DEVELOPER_ERROR",
				"Google does not know this app. Its project needs an Android client with the package name " +
					"${context.packageName} and the SHA-1 of the key that signed this build, and \"webClientId\" has to be " +
					"its Web client. Google said: $message",
				error,
			)
			throw when (error) {
				is GetCredentialCancellationException -> return mapOf("type" to "cancelled")
				is GetCredentialInterruptedException -> ModuleError("IN_PROGRESS", message, error)
				is GetCredentialProviderConfigurationException -> ModuleError(NO_PLAY_SERVICES, message, error)
				else -> ModuleError("ERR_GOOGLE_SIGN_IN", message.ifEmpty { error.type }, error)
			}
		}
		if (credential !is CustomCredential || credential.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
			throw ModuleError("ERR_GOOGLE_SIGN_IN", "Google answered with a ${credential.type}")
		}
		val google = GoogleIdTokenCredential.createFrom(credential.data)
		// Nobody checked the token here. That is for the server.
		val claims = JSONObject(Base64.decode(google.idToken.split(".")[1], Base64.URL_SAFE).decodeToString())
		return mapOf(
			"type" to "success",
			"data" to mapOf(
				"idToken" to google.idToken,
				"user" to mapOf(
					"id" to claims.getString("sub"),
					"email" to claims.optString("email").ifEmpty { google.id },
					"name" to google.displayName,
					"givenName" to google.givenName,
					"familyName" to google.familyName,
					"photo" to google.profilePictureUri?.toString(),
				),
			),
		)
	}
}
