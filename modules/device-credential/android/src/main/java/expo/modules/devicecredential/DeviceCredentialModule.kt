package expo.modules.devicecredential

import android.app.KeyguardManager
import android.hardware.biometrics.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import android.hardware.biometrics.BiometricPrompt
import android.os.Build
import android.os.CancellationSignal
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class DeviceCredentialModule : Module() {
  private companion object {
    var unlocked = false
  }

  override fun definition() = ModuleDefinition {
    Name("DeviceCredential")

    Function("isUnlocked") { unlocked }
    Function("isSecure") {
      Build.VERSION.SDK_INT >= 30 &&
        appContext.reactContext?.getSystemService(KeyguardManager::class.java)?.isDeviceSecure == true
    }

    AsyncFunction("confirm") { promise: Promise ->
      val activity = appContext.currentActivity
      // The older keyguard intent can also accept enrolled biometrics. Fail closed.
      if (Build.VERSION.SDK_INT < 30 || activity == null ||
          activity.getSystemService(KeyguardManager::class.java)?.isDeviceSecure != true) {
        promise.resolve(false)
        return@AsyncFunction
      }

      BiometricPrompt.Builder(activity)
        .setTitle("Confirm your screen lock")
        .setAllowedAuthenticators(DEVICE_CREDENTIAL)
        .build()
        .authenticate(CancellationSignal(), activity.mainExecutor,
          object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
              unlocked = result.authenticationType == BiometricPrompt.AUTHENTICATION_RESULT_TYPE_DEVICE_CREDENTIAL
              promise.resolve(unlocked)
            }

            override fun onAuthenticationError(code: Int, message: CharSequence) {
              promise.resolve(false)
            }
          })
    }.runOnQueue(Queues.MAIN)
  }
}
