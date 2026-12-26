package app.nummo.android

import android.content.ComponentName
import android.content.pm.PackageManager
import android.graphics.Color
import android.hardware.biometrics.BiometricManager
import android.hardware.biometrics.BiometricPrompt
import android.os.Build
import android.os.CancellationSignal
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.VibratorManager
import android.view.HapticFeedbackConstants
import org.json.JSONArray
import org.json.JSONObject

// MainActivity checks the source origin before dispatching. Methods run off the UI thread as in the legacy bridge.
class NummoBridge(private val activity: MainActivity) {
    @Volatile
    var authenticating = false
        private set
    private val prompts = HashMap<String, CancellationSignal>()
    private val google = GoogleSignIn(activity)

    fun dispatch(payload: String, defaultValue: String?): String {
        val request = JSONArray(payload)
        fun text(index: Int) = request.get(index) as String
        fun number(index: Int) = request.get(index) as Number
        val value = when (text(0)) {
            "haptic" -> haptic(text(1))
            "dictate" -> {
                val id = text(1)
                val language = text(2)
                activity.runOnUiThread { activity.dictate(id, language) }
            }
            "startDictation" -> {
                val id = text(1)
                val language = text(2)
                activity.runOnUiThread { activity.startDictation(id, language) }
            }
            "endDictation" -> {
                val id = text(1)
                val keep = request.get(2) as Boolean
                activity.runOnUiThread { activity.endDictation(id, keep) }
            }
            "showKeyboard" -> showKeyboard()
            "setSystemBars" -> setSystemBars(text(1), request.get(2) as Boolean)
            "setThemeMode" -> setThemeMode(text(1))
            "setLockEnabled" -> setLockEnabled(request.get(1) as Boolean)
            "saveFile" -> saveFile(text(1), text(2), if (request.length() == 3) requireNotNull(defaultValue) else text(3))
            "saveFileResult" -> saveFile(text(2), text(3), requireNotNull(defaultValue), text(1))
            "canAuthenticate" -> canAuthenticate()
            "authenticate" -> authenticate(text(1))
            "cancelAuthentication" -> cancelAuthentication(text(1))
            "appVersion" -> appVersion()
            "topInset" -> topInset()
            "bottomInset" -> bottomInset()
            "viewportHeight" -> viewportHeight()
            "navigationInset" -> navigationInset()
            "imeTransitions" -> imeTransitions()
            "imeEager" -> imeEager(request.get(1) as Boolean)
            "imeClosing" -> imeClosing()
            "systemColors" -> systemColors()
            "appIcon" -> appIcon()
            "setAppIcon" -> setAppIcon(text(1))
            "googleProject" -> googleProject()
            "googleClientId" -> googleClientId()
            "googleSignIn" -> googleSignIn(text(1))
            "googleSignOut" -> googleSignOut()
            "notificationStatus" -> notificationStatus()
            "requestNotifications" -> requestNotifications(text(1))
            "scheduleNotifications" -> scheduleNotifications(text(1), text(2))
            "disableNotifications" -> disableNotifications()
            "testNotification" -> testNotification(text(1), number(2).toInt())
            "takeSnoozes" -> takeSnoozes()
            "openNotificationSettings" -> openNotificationSettings()
            "canInstallUpdates" -> canInstallUpdates()
            "allowUpdateInstalls" -> allowUpdateInstalls(text(1))
            "updateDownload" -> updateDownload(text(1), text(2), text(3), text(4), number(5).toDouble())
            "updateCancel" -> updateCancel(text(1))
            "updateInstall" -> updateInstall(text(1))
            else -> throw IllegalArgumentException("Unknown bridge method")
        }
        return JSONObject().put("value", if (value is String || value is Boolean || value is Number) value else JSONObject.NULL).toString()
    }

    // Android's touch feedback, as native controls use it: it follows the system's touch-feedback setting and keeps
    // working on silent and in Do Not Disturb (navigator.vibrate in Chrome does not). `tap` a heavy click (LONG_PRESS, the
    // step above VIRTUAL_KEY's click, which felt slightly too weak: 0.3.2, 23 November, on request), `tick` the softest effect,
    // for the close steps of the dragged scrollbar (SEGMENT_FREQUENT_TICK, made for that, from Android 14; 1.0.11, on request).
    fun haptic(kind: String) {
        if (kind == "tick" && softTick()) return
        val effect = when (kind) {
            "tap" -> HapticFeedbackConstants.LONG_PRESS
            "tick" -> if (Build.VERSION.SDK_INT >= 34) HapticFeedbackConstants.SEGMENT_FREQUENT_TICK else HapticFeedbackConstants.TEXT_HANDLE_MOVE
            else -> return
        }
        activity.runOnUiThread { activity.webView.performHapticFeedback(effect) }
    }

    // The scrollbar's tick from 1.0.12 (on request, softer): a low tick below its full strength (0.35 in 1.0.12, too weak: 0.6 from 1.0.13). USAGE_TOUCH follows the system's
    // touch-feedback setting like performHapticFeedback. False where the phone cannot play it: the ready-made effect is used.
    private fun softTick(): Boolean {
        if (Build.VERSION.SDK_INT < 33) return false
        val vibrator = activity.getSystemService(VibratorManager::class.java)?.defaultVibrator ?: return false
        val tick = VibrationEffect.Composition.PRIMITIVE_LOW_TICK
        if (!vibrator.areAllPrimitivesSupported(tick)) return false
        return try {
            vibrator.vibrate(VibrationEffect.startComposition().addPrimitive(tick, softTickScale).compose(),
                VibrationAttributes.createForUsage(VibrationAttributes.USAGE_TOUCH))
            true
        } catch (_: RuntimeException) { false }
    }

    // Older web bundles request the keyboard after focusing a field programmatically.
    private fun showKeyboard() {
        activity.runOnUiThread {
            activity.webView.requestFocus()
            activity.getSystemService(android.view.inputmethod.InputMethodManager::class.java)?.showSoftInput(activity.webView, 0)
        }
    }

    fun setSystemBars(color: String, dark: Boolean) {
        if (!colorPattern.matches(color)) return
        val value = Color.parseColor(color)
        activity.runOnUiThread {
            activity.applyBars(value, dark)
            activity.saveBars(value, dark)
        }
    }

    // The app lock is on or off (MainActivity.setLockEnabled).
    private fun setLockEnabled(enabled: Boolean) {
        activity.runOnUiThread { activity.setLockEnabled(enabled) }
    }

    // "Tema" of the page (light, dark or system), for the start screen (MainActivity.setThemeMode).
    private fun setThemeMode(mode: String) {
        activity.runOnUiThread { activity.setThemeMode(mode) }
    }

    // With an `id` (from 1.0.16) the page is told how it ended, through `window.nummoAndroidResult(id, outcome)`: ok only once the file is written.
    fun saveFile(name: String, mime: String, content: String, id: String? = null) {
        val safeName = name.replace(unsafeName, "_").take(100).ifBlank { "nummo" }
        val type = mime.substringBefore(';').trim().ifBlank { "application/octet-stream" }
        val bytes = content.toByteArray(Charsets.UTF_8)
        activity.runOnUiThread { activity.saveFile(safeName, type, bytes, id) }
    }

    fun canAuthenticate(): Boolean =
        activity.getSystemService(BiometricManager::class.java)?.canAuthenticate(authenticators) == BiometricManager.BIOMETRIC_SUCCESS

    // The answer goes back through `window.nummoAndroidResult(id, outcome)`: ok, cancelled, unavailable or error.
    fun authenticate(id: String) {
        activity.runOnUiThread { start(id) }
    }

    fun cancelAuthentication(id: String) {
        activity.runOnUiThread { prompts.remove(id)?.cancel() }
    }

    // The app's own version for the "Info" page (0.3.5, 26 November, on request): the browser and the installed web app have
    // none to show. JSON `{"name":"0.3.5","code":8}`, validated by the page.
    fun appVersion(): String = "{\"name\":\"${BuildConfig.VERSION_NAME}\",\"code\":${BuildConfig.VERSION_CODE}}"

    // Status bar height in CSS pixels (0.3.12, 27 November, on request): the page extends its glass top bar under it.
    fun topInset(): Float = activity.topInsetDp

    fun bottomInset(): Float = activity.bottomInsetDp

    fun viewportHeight(): Float = activity.viewportHeightDp

    fun navigationInset(): Float = activity.navigationInsetDp

    // The page animates the keyboard's travel itself (1.0.0, MainActivity.startImeTransition): from now until the next page load.
    fun imeTransitions(): Boolean {
        activity.imeTransitions = true
        return true
    }

    // While a field has the focus: whether the WebView may grow as soon as the keyboard is about to close, before the page is told
    // (not with a sheet standing on the keyboard, which the page must lift first). See MainActivity.growBeforeKeyboard.
    private fun imeEager(eager: Boolean) {
        activity.runOnUiThread { activity.setImeEager(eager) }
    }

    // The focus left the last text field: Android is about to close the keyboard.
    private fun imeClosing() {
        activity.runOnUiThread { activity.growBeforeKeyboard() }
    }

    // Material You (0.3.11, 27 November, on request): the system's tonal palettes (Android 12+, taken from the wallpaper) as JSON
    // `{"a1":{"0":"#FFFFFF",…,"1000":"#000000"},"a2":…,"a3":…,"n1":…,"n2":…}`; "" before Android 12. The page validates it.
    fun systemColors(): String {
        if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.S) return ""
        val tones = intArrayOf(0, 10, 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000)
        val ids = mapOf(
            "a1" to intArrayOf(android.R.color.system_accent1_0, android.R.color.system_accent1_10, android.R.color.system_accent1_50, android.R.color.system_accent1_100, android.R.color.system_accent1_200, android.R.color.system_accent1_300, android.R.color.system_accent1_400, android.R.color.system_accent1_500, android.R.color.system_accent1_600, android.R.color.system_accent1_700, android.R.color.system_accent1_800, android.R.color.system_accent1_900, android.R.color.system_accent1_1000),
            "a2" to intArrayOf(android.R.color.system_accent2_0, android.R.color.system_accent2_10, android.R.color.system_accent2_50, android.R.color.system_accent2_100, android.R.color.system_accent2_200, android.R.color.system_accent2_300, android.R.color.system_accent2_400, android.R.color.system_accent2_500, android.R.color.system_accent2_600, android.R.color.system_accent2_700, android.R.color.system_accent2_800, android.R.color.system_accent2_900, android.R.color.system_accent2_1000),
            "a3" to intArrayOf(android.R.color.system_accent3_0, android.R.color.system_accent3_10, android.R.color.system_accent3_50, android.R.color.system_accent3_100, android.R.color.system_accent3_200, android.R.color.system_accent3_300, android.R.color.system_accent3_400, android.R.color.system_accent3_500, android.R.color.system_accent3_600, android.R.color.system_accent3_700, android.R.color.system_accent3_800, android.R.color.system_accent3_900, android.R.color.system_accent3_1000),
            "n1" to intArrayOf(android.R.color.system_neutral1_0, android.R.color.system_neutral1_10, android.R.color.system_neutral1_50, android.R.color.system_neutral1_100, android.R.color.system_neutral1_200, android.R.color.system_neutral1_300, android.R.color.system_neutral1_400, android.R.color.system_neutral1_500, android.R.color.system_neutral1_600, android.R.color.system_neutral1_700, android.R.color.system_neutral1_800, android.R.color.system_neutral1_900, android.R.color.system_neutral1_1000),
            "n2" to intArrayOf(android.R.color.system_neutral2_0, android.R.color.system_neutral2_10, android.R.color.system_neutral2_50, android.R.color.system_neutral2_100, android.R.color.system_neutral2_200, android.R.color.system_neutral2_300, android.R.color.system_neutral2_400, android.R.color.system_neutral2_500, android.R.color.system_neutral2_600, android.R.color.system_neutral2_700, android.R.color.system_neutral2_800, android.R.color.system_neutral2_900, android.R.color.system_neutral2_1000),
        )
        return try {
            ids.entries.joinToString(",", "{", "}") { (name, colors) ->
                "\"$name\":" + tones.indices.joinToString(",", "{", "}") { i ->
                    "\"${tones[i]}\":\"" + String.format("#%06X", activity.getColor(colors[i]) and 0xFFFFFF) + "\""
                }
            }
        } catch (e: Exception) { "" }
    }

    // The launcher icon (0.3.14, "Icona dell'app"): one activity-alias per icon (AndroidManifest), exactly one enabled. `appIcon` = the id of the
    // enabled one ("default" if none is), `setAppIcon` enables the chosen alias first and then disables the others (DONT_KILL_APP: the
    // app keeps running; the launcher may take a few seconds to redraw). Ids: default, light, original ("Pixel art" since
    // 24 December: id and alias kept, or a phone using it would lose its launcher entry on update).
    private val iconAliases = mapOf("default" to "app.nummo.android.IconDefault", "light" to "app.nummo.android.IconLight", "original" to "app.nummo.android.IconOriginal")

    fun appIcon(): String {
        val manager = activity.packageManager
        return iconAliases.entries.firstOrNull { (_, alias) ->
            manager.getComponentEnabledSetting(ComponentName(activity, alias)) == PackageManager.COMPONENT_ENABLED_STATE_ENABLED
        }?.key ?: "default"
    }

    fun setAppIcon(id: String) {
        val chosen = iconAliases[id] ?: return
        val manager = activity.packageManager
        manager.setComponentEnabledSetting(ComponentName(activity, chosen), PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP)
        for (alias in iconAliases.values) if (alias != chosen) {
            manager.setComponentEnabledSetting(ComponentName(activity, alias), PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP)
        }
    }

    // Google sign-in (GoogleSignIn.kt): the project the app is registered with ("" without a client ID: Standard only),
    // the token through `window.nummoAndroidResult(id, outcome, idToken)`, and the account forgotten after "Esci".
    fun googleProject(): String = google.project

    // Public OAuth web client ID: owners may authorize this app in their Firebase Google provider.
    fun googleClientId(): String = if (google.project.isEmpty()) "" else BuildConfig.GOOGLE_CLIENT_ID

    fun googleSignIn(id: String) {
        activity.runOnUiThread { google.signIn(id) }
    }

    fun googleSignOut() {
        activity.runOnUiThread { google.signOut() }
    }

    // System notifications (Reminders.kt): the page's reminder times scheduled as local notifications.
    // Status: active, off or denied (blocked in Android's settings, or the permission refused for good).
    fun notificationStatus(): String = activity.notificationStatus()

    // Asks the permission (Android 13+) and turns them on: ok, cancelled (refused this time) or unavailable (refused for good).
    fun requestNotifications(id: String) {
        activity.runOnUiThread { activity.requestNotifications(id) }
    }

    fun scheduleNotifications(lang: String, jobs: String): Boolean {
        if (!Reminders.enabled(activity) || !Reminders.permitted(activity)) return false
        Reminders.replace(activity, lang, Reminders.parse(jobs))
        return true
    }

    fun disableNotifications() = Reminders.setEnabled(activity, false)

    fun testNotification(lang: String, delaySeconds: Int) = Reminders.test(activity, lang, delaySeconds.coerceIn(0, 600))

    // "Ricordamelo tra 3 giorni" pressed on a notification: the times, read once (JSON array of ISO instants).
    fun takeSnoozes(): String = Reminders.snoozes(activity)

    fun openNotificationSettings() {
        activity.runOnUiThread { activity.openNotificationSettings() }
    }

    // Updates from the repository's GitHub Releases (Updater.kt, 0.3.6): may Nummo install apps (Android's "install unknown
    // apps"), its settings page (answer ok when allowed on the way back), download and verify an APK (progress through
    // `window.nummoAndroidUpdate`, the end through `nummoAndroidResult(id, outcome, reason)`), cancel it, install it (Android
    // asks the user to confirm).
    fun canInstallUpdates(): Boolean = activity.packageManager.canRequestPackageInstalls()

    fun allowUpdateInstalls(id: String) {
        activity.runOnUiThread { activity.allowUpdateInstalls(id) }
    }

    fun updateDownload(id: String, url: String, sha256: String, sha256Url: String, size: Double) =
        Updater.download(activity, id, url, sha256, sha256Url, size.toLong())

    fun updateCancel(id: String) = Updater.cancel(id)

    fun updateInstall(id: String) = Updater.install(activity, id)

    private fun start(id: String) {
        val signal = CancellationSignal()
        prompts[id] = signal
        authenticating = true
        try {
            BiometricPrompt.Builder(activity)
                .setTitle(activity.getString(R.string.unlock_title))
                .setAllowedAuthenticators(authenticators)
                .setConfirmationRequired(false)
                .build()
                .authenticate(signal, activity.mainExecutor, object : BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult?) = finish(id, "ok")
                    override fun onAuthenticationError(code: Int, message: CharSequence?) = finish(id, outcomeOf(code))
                })
        } catch (_: RuntimeException) {
            finish(id, "unavailable")
        }
    }

    private fun finish(id: String, outcome: String) {
        prompts.remove(id)
        authenticating = prompts.isNotEmpty()
        activity.deliver(id, outcome)
    }

    private fun outcomeOf(code: Int): String = when (code) {
        BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED, BiometricPrompt.BIOMETRIC_ERROR_CANCELED,
        BiometricPrompt.BIOMETRIC_ERROR_TIMEOUT -> "cancelled"
        BiometricPrompt.BIOMETRIC_ERROR_HW_NOT_PRESENT, BiometricPrompt.BIOMETRIC_ERROR_HW_UNAVAILABLE,
        BiometricPrompt.BIOMETRIC_ERROR_NO_BIOMETRICS, BiometricPrompt.BIOMETRIC_ERROR_NO_DEVICE_CREDENTIAL,
        BiometricPrompt.BIOMETRIC_ERROR_SECURITY_UPDATE_REQUIRED -> "unavailable"
        else -> "error"
    }

    private companion object {
        // Fingerprint or face, or the screen-lock PIN/pattern/password: the same choice as the browser's passkey prompt.
        const val authenticators = BiometricManager.Authenticators.BIOMETRIC_WEAK or BiometricManager.Authenticators.DEVICE_CREDENTIAL
        val colorPattern = Regex("^#[0-9A-Fa-f]{6}$")
        const val softTickScale = 0.6f
        val unsafeName = Regex("[\\\\/:*?\"<>|\\p{Cntrl}]")
    }
}
