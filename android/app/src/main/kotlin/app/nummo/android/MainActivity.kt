package app.nummo.android

import android.Manifest
import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.app.Activity
import android.app.UiModeManager
import android.content.ActivityNotFoundException
import android.content.Intent
import android.speech.RecognizerIntent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.provider.Settings
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.view.WindowInsets
import android.view.WindowInsetsAnimation
import android.view.WindowInsetsController
import android.view.animation.Interpolator
import android.webkit.PermissionRequest
import android.webkit.JsPromptResult
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import org.json.JSONObject
import java.time.Duration
import java.time.Instant
import java.util.Locale
import java.util.concurrent.Executors
import kotlin.math.roundToInt

// Nummo's Android app: the published site in a WebView, with a small native bridge (NummoBridge) for what a page cannot
// do in Chrome: haptics through Android's touch feedback, the system bars in the page's colour, saving files and the
// device's unlock. Only the site's own origin is loaded here; every other link opens outside the app.
class MainActivity : Activity() {
    lateinit var webView: WebView
        private set
    private lateinit var root: FrameLayout
    private lateinit var bridge: NummoBridge
    private val bridgeCalls = Executors.newSingleThreadExecutor()
    private val home: Uri = Uri.parse(BuildConfig.NUMMO_URL)
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var captureRequest: PermissionRequest? = null
    private var pendingFile: ByteArray? = null
    private var pendingSave: String? = null
    // A picker, a permission dialog, a save sheet or the Google account sheet of the app itself is in front: the page stays
    // "visible", as a dialog of its own would (otherwise the app lock set to "Subito" would lock on the way back).
    var awayForResult = false
    private var backCallback: OnBackInvokedCallback? = null
    private var notificationRequest: String? = null
    private var installPermissionRequest: String? = null
    // A tapped notification the page has not received yet (sendOpenedNotification).
    private var openedNotification: String? = null
    // An invitation opened while the page was not ready (sendOpenedInvitation).
    private var openedInvitation: String? = null
    // The page has drawn its first frame (onPageCommitVisible): until then the system splash stays (see holdSplash).
    private var pageVisible = false

    // Height of the status bar (and cutout) in dp = CSS pixels, read by the page through `topInset` and pushed when it changes.
    var topInsetDp = 0f
        private set
    // Height of the navigation bar (gesture bar) in dp, 0 while the keyboard is open (0.3.15): the page draws under it too.
    var bottomInsetDp = 0f
        private set

    // The keyboard is opening or closing (0.3.18): the padding follows its animation instead of jumping to the final height.
    private val keyboardAnimations = mutableSetOf<WindowInsetsAnimation>()
    @Volatile var viewportHeightDp = 0f
        private set
    @Volatile var navigationInsetDp = 0f
        private set

    // Keyboard transitions (1.0.0, docs/android-tastiera.md), turned on by the page (NummoBridge.imeTransitions) and off at every
    // page load: the WebView no longer changes size at every frame of the keyboard's animation. It grows once when the keyboard
    // starts closing (after the page has been told, so it can keep its sheets over the keyboard) and shrinks once when the
    // keyboard has finished opening (the part it leaves out is under the keyboard by then); the page animates the travel.
    @Volatile var imeTransitions = false
    // Where the keyboard is heading (from the insets) and where it is now (from the animation), in pixels.
    private var imeTargetPx = 0
    private var imeCurrentPx = 0
    var imeTargetDp = 0f
        private set
    // A WebView that grows when the keyboard is already moving draws the new part one to four frames late, and an empty strip shows
    // above the keyboard (23 December, measured on a Pixel 8). When the page allows it (`imeEager`) the WebView grows earlier, under
    // the keyboard still in place: as the focus leaves the field (`imeClosing`), or as Android prepares the animation (Back).
    private var imeEager = false
    private var grownEarly = false
    // What the page showed behind the keyboard, for the frames the WebView still needs then.
    private lateinit var backdrop: KeyboardBackdrop
    private val undoEarlyGrowth = Runnable { restoreEarlyGrowth() }

    fun setImeEager(eager: Boolean) {
        imeEager = eager
        // A field has the focus again: the keyboard stays.
        restoreEarlyGrowth()
    }

    fun growBeforeKeyboard() {
        if (!imeTransitions || !imeEager || keyboardAnimations.isNotEmpty() || root.paddingBottom == 0) return
        grownEarly = true
        backdrop.show(root.paddingBottom)
        root.setPadding(root.paddingLeft, 0, root.paddingRight, 0)
        root.removeCallbacks(undoEarlyGrowth)
        root.postDelayed(undoEarlyGrowth, earlyGrowthLimitMs)
    }

    // The keyboard did not close after all: the WebView ends above it again. During an animation onEnd does it.
    private fun restoreEarlyGrowth() {
        if (!grownEarly) return
        root.removeCallbacks(undoEarlyGrowth)
        grownEarly = false
        if (keyboardAnimations.isEmpty()) {
            backdrop.hide()
            shrink()
        }
    }

    // Left with the keyboard open: Android often closes it meanwhile, without an animation. The WebView is made whole while nobody
    // sees it, and on return stays so until it is known whether the keyboard is still there.
    private var returning = false
    private var returnReady = false
    private var returnUnlocked = false
    private var returns = 0
    // The WebView shrinks only through captureThenShrink (or back to a height whose picture is still there).
    private var capturing = false
    private var shrinkAllowed = false

    private fun shrink() {
        shrinkAllowed = true
        root.requestApplyInsets()
    }

    private fun captureThenShrink() {
        capturing = true
        backdrop.capture(imeTargetPx) {
            capturing = false
            shrink()
        }
    }

    private fun leaveWithKeyboard() {
        backdrop.clear()
        returns++
        if (!imeTransitions || (root.paddingBottom == 0 && !returning)) return
        root.removeCallbacks(undoEarlyGrowth)
        grownEarly = false
        returning = true
        returnReady = false
        root.setPadding(root.paddingLeft, 0, root.paddingRight, 0)
    }

    // The page may lock on return (AppLock): a picture taken before would show it over the lock screen. So the page is drawn first,
    // then asked. Without an answer in time there is no picture.
    private fun settleReturn() {
        if (!returning) return
        val current = ++returns
        val ready = { unlocked: Boolean ->
            if (current == returns && returning && !returnReady) {
                returnReady = true
                returnUnlocked = unlocked
                finishReturn()
            }
        }
        root.requestApplyInsets()
        root.postDelayed({ ready(false) }, returnLimitMs)
        root.postDelayed({
            if (current == returns && !isDestroyed && hasTrustedPage()) webView.postVisualStateCallback(current.toLong(), object : WebView.VisualStateCallback() {
                override fun onComplete(id: Long) {
                    if (current != returns || isDestroyed) return
                    askUnlocked(current, ready)
                }
            })
        }, returnSettleMs)
    }

    // Not under the lock's cover, which would be in the picture: two frames after it has gone.
    private fun askUnlocked(current: Int, ready: (Boolean) -> Unit) {
        if (current != returns || isDestroyed) return
        if (lockCover != null) {
            root.postOnAnimation { root.postOnAnimation { askUnlocked(current, ready) } }
            return
        }
        webView.evaluateJavascript("!document.querySelector('[data-app-lock]>*')") { ready(it == "true") }
    }

    private fun finishReturn() {
        if (!returning || !returnReady || keyboardAnimations.isNotEmpty()) return
        returning = false
        if (imeTargetPx == 0) root.requestApplyInsets() else if (returnUnlocked) captureThenShrink() else shrink()
    }

    fun sendTopInset() {
        if (::webView.isInitialized) webView.evaluateJavascript(
            "window.nummoAndroidInsets&&window.nummoAndroidInsets($topInsetDp,$bottomInsetDp,$viewportHeightDp,$navigationInsetDp,$imeTargetDp)", null
        )
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        // Edge to edge on every version (Android 15+ imposes it): the bars are transparent over the root view, whose
        // background is the page's colour, and the WebView sits inside the bars (and above the keyboard) as padding.
        // Deprecated from Android 15 (where edge to edge is the rule), still needed on Android 11–14.
        @Suppress("DEPRECATION")
        run {
            window.setDecorFitsSystemWindows(false)
            window.statusBarColor = Color.TRANSPARENT
            window.navigationBarColor = Color.TRANSPARENT
            window.isStatusBarContrastEnforced = false
        }
        window.isNavigationBarContrastEnforced = false
        root = FrameLayout(this)
        webView = WebView(this)
        root.addView(webView, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        root.addOnLayoutChangeListener { _, _, top, _, bottom, _, _, _, _ ->
            val height = (bottom - top) / resources.displayMetrics.density
            if (height != viewportHeightDp) {
                viewportHeightDp = height
                sendTopInset()
            }
        }
        setContentView(root)
        backdrop = KeyboardBackdrop(window, root, webView)
        registerBack()
        root.setOnApplyWindowInsetsListener { view, insets ->
            val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
            val keyboard = insets.getInsets(WindowInsets.Type.ime())
            // No top padding (0.3.12, 27 November, on request): the page draws under the status bar, where its blurred glass top
            // bar extends (as in Morphe); the inset goes to the page, which pads its own top bar with it.
            // Nor at the bottom (0.3.15, 28 November, on request, as in Morphe): the page draws under the navigation bar, so
            // only the gesture handle shows; with the keyboard open the WebView ends above it and there is nothing to pad.
            // Android hands the final keyboard height at once when the animation starts: while it runs, onProgress below sets the
            // bottom padding frame by frame (0.3.18, 28 November, from a recording: the page jumped above the keyboard, which then
            // caught up a few frames later).
            // With imeTransitions the padding changes during an animation only in startImeTransition (growing) and at its end.
            imeTargetPx = keyboard.bottom
            if (keyboardAnimations.isEmpty()) imeCurrentPx = keyboard.bottom
            // Open without an animation (on return Android may report it open, closed and open again): the picture comes first.
            if (imeTransitions && keyboard.bottom > 0 && view.paddingBottom == 0 && keyboardAnimations.isEmpty() &&
                !grownEarly && !returning && !capturing && !shrinkAllowed) {
                returning = true
                returnReady = false
                settleReturn()
            }
            val settled = keyboardAnimations.isEmpty() && !grownEarly && !returning && !capturing
            val padding = if (settled) keyboard.bottom else view.paddingBottom
            if (settled) shrinkAllowed = false
            // Closed without an animation.
            if (imeTransitions && keyboardAnimations.isEmpty() && keyboard.bottom == 0) {
                if (padding == 0 && view.paddingBottom > 0) backdrop.show(view.paddingBottom)
                backdrop.release()
            }
            if (view.paddingLeft != bars.left || view.paddingRight != bars.right || view.paddingBottom != padding) {
                view.setPadding(bars.left, 0, bars.right, padding)
            }
            val density = resources.displayMetrics.density
            val top = bars.top / density
            val navigation = insets.getInsetsIgnoringVisibility(
                WindowInsets.Type.navigationBars() or WindowInsets.Type.displayCutout()
            ).bottom / density
            // The web layer uses the animated viewport to derive the remaining navigation inset.
            // Publish the stable fallback with the final layout, avoiding an early inset jump.
            val bottom = if (keyboardAnimations.isNotEmpty()) bottomInsetDp else if (keyboard.bottom > 0) 0f else bars.bottom / density
            // The keyboard's target goes to the page as soon as Android announces it: the page's keyboard state starts with it.
            val ime = keyboard.bottom / density
            if (top != topInsetDp || bottom != bottomInsetDp || navigation != navigationInsetDp || ime != imeTargetDp) {
                topInsetDp = top
                bottomInsetDp = bottom
                navigationInsetDp = navigation
                imeTargetDp = ime
                sendTopInset()
            }
            WindowInsets.CONSUMED
        }
        root.setWindowInsetsAnimationCallback(object : WindowInsetsAnimation.Callback(DISPATCH_MODE_STOP) {
            private fun isKeyboard(animation: WindowInsetsAnimation) = animation.typeMask and WindowInsets.Type.ime() != 0
            override fun onPrepare(animation: WindowInsetsAnimation) {
                if (!isKeyboard(animation)) return
                // With the keyboard up, the next animation closes it.
                if (imeCurrentPx > 0) growBeforeKeyboard()
                keyboardAnimations.add(animation)
            }
            override fun onStart(animation: WindowInsetsAnimation, bounds: WindowInsetsAnimation.Bounds): WindowInsetsAnimation.Bounds {
                if (imeTransitions && isKeyboard(animation)) startImeTransition(animation)
                return bounds
            }
            override fun onProgress(insets: WindowInsets, runningAnimations: List<WindowInsetsAnimation>): WindowInsets {
                if (runningAnimations.any(::isKeyboard)) {
                    val keyboard = insets.getInsets(WindowInsets.Type.ime()).bottom
                    imeCurrentPx = keyboard
                    // Pages without imeTransitions (older bundles): the padding follows the animation frame by frame (0.3.18).
                    if (!imeTransitions && keyboard != root.paddingBottom) root.setPadding(root.paddingLeft, 0, root.paddingRight, keyboard)
                }
                return insets
            }
            override fun onEnd(animation: WindowInsetsAnimation) {
                // A reversal can prepare a new IME animation before the previous one ends.
                if (keyboardAnimations.remove(animation) && keyboardAnimations.isEmpty()) {
                    root.removeCallbacks(undoEarlyGrowth)
                    grownEarly = false
                    if (imeTargetPx == 0) backdrop.release()
                    // Opened: the WebView is still whole, the picture is taken before it shrinks.
                    if (returning) finishReturn()
                    else if (imeTransitions && imeTargetPx > 0 && root.paddingBottom == 0) captureThenShrink()
                    else root.requestApplyInsets()
                    if (imeTransitions) sendBridgeEvent("window.nummoAndroidImeEnd&&window.nummoAndroidImeEnd()")
                }
            }
        })
        val saved = getSharedPreferences(barsPreferences, MODE_PRIVATE)
        val startColor = saved.getInt("color", getColor(R.color.start_background))
        applyBars(startColor, saved.getBoolean("dark", resources.configuration.isNightModeActive))
        hidePreview(saved.getBoolean("lockEnabled", false))
        holdSplash()
        finishSplash()
        bridge = NummoBridge(this)
        Updater.attach(this)
        // A downloaded update already installed (or stale) is deleted at a fresh start.
        if (savedInstanceState == null) Thread { runCatching { Updater.cleanStale(applicationContext) } }.start()
        configure(webView)
        if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) webView.loadUrl(startUrl(intent))
    }

    // The page learns where the keyboard is, where it goes, how much of it the WebView already leaves out, and the animation's
    // duration and curve (its interpolator sampled into a CSS linear() easing). Only once the page has its starting point may the
    // WebView grow (keyboard closing); it never shrinks during the animation (onEnd: requestApplyInsets does it).
    private fun startImeTransition(animation: WindowInsetsAnimation) {
        val density = resources.displayMetrics.density
        val grow = {
            if (keyboardAnimations.isNotEmpty() && imeTargetPx < root.paddingBottom) {
                if (imeTargetPx == 0) backdrop.show(root.paddingBottom)
                root.setPadding(root.paddingLeft, 0, root.paddingRight, imeTargetPx)
            }
        }
        if (isDestroyed || !hasTrustedPage()) { grow(); return }
        val script = "window.nummoAndroidIme&&window.nummoAndroidIme(${imeCurrentPx / density},${imeTargetPx / density}," +
            "${root.paddingBottom / density},${animation.durationMillis},${JSONObject.quote(easing(animation.interpolator))})"
        webView.evaluateJavascript(script) { grow() }
    }

    private fun easing(interpolator: Interpolator?): String {
        if (interpolator == null) return "linear"
        return (0..imeEasingSteps).joinToString(",", "linear(", ")") { step ->
            String.format(Locale.ROOT, "%.4f", interpolator.getInterpolation(step / imeEasingSteps.toFloat()).coerceIn(-1f, 2f))
        }
    }

    // The system splash leaves at the activity's first frame, which used to be an empty (black) WebView while the page was
    // still loading (25 November, from a recording of the start). The first frame now waits for the page's own first
    // frame, at most splashLimitMs: a page that cannot load (offline, server down) still shows its error.
    private fun holdSplash() {
        val started = SystemClock.uptimeMillis()
        root.viewTreeObserver.addOnPreDrawListener(object : ViewTreeObserver.OnPreDrawListener {
            override fun onPreDraw(): Boolean {
                if (!pageVisible && SystemClock.uptimeMillis() - started < splashLimitMs) return false
                root.viewTreeObserver.removeOnPreDrawListener(this)
                return true
            }
        })
    }

    // The page loads under the splash while the logo draws itself: a page ready first waits for the end of that animation (at most
    // 0.9 s from its start), then the splash fades. A page that takes longer waits for nothing.
    private fun finishSplash() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
        splashScreen.setOnExitAnimationListener { splash ->
            val start = splash.iconAnimationStart
            val duration = splash.iconAnimationDuration
            val remaining = if (start == null || duration == null || !ValueAnimator.areAnimatorsEnabled()) 0L
                else Duration.between(Instant.now(), start.plus(duration)).toMillis().coerceIn(0L, duration.toMillis())
            // The logo is on a surface of its own, which does not follow the alpha of the splash around it.
            splash.iconView?.animate()?.alpha(0f)?.setStartDelay(remaining)?.setDuration(splashFadeMs)?.start()
            splash.animate().alpha(0f).setStartDelay(remaining).setDuration(splashFadeMs).withEndAction { splash.remove() }.start()
        }
    }

    // With the app lock on Android keeps no picture of the app: it would show the page (and the keyboard) in the recent apps, and for up
    // to 0.7 s on return, before the lock screen (23 December, measured on a Pixel 8). Kept here, so it holds from the next start,
    // before the page says it again. Android 13+: earlier versions have only FLAG_SECURE, which would also forbid screenshots.
    fun setLockEnabled(enabled: Boolean) {
        getSharedPreferences(barsPreferences, MODE_PRIVATE).edit().putBoolean("lockEnabled", enabled).apply()
        hidePreview(enabled)
    }

    private var lockEnabled = false
    // Without Android's picture the WebView shows its last drawing for two or three frames on return, before the lock screen: left with the
    // lock on, it is covered with the page's colour until the page knows it is visible (it locks then) and has drawn that.
    private var lockCover: ColorDrawable? = null
    private var lockCovers = 0L

    private fun coverForLock() {
        if (!lockEnabled || lockCover != null) return
        lockCover = ColorDrawable((root.background as? ColorDrawable)?.color ?: getColor(R.color.start_background)).apply {
            setBounds(0, 0, root.width, root.height)
            root.overlay.add(this)
        }
    }

    private fun uncover() {
        lockCovers++
        lockCover?.let(root.overlay::remove)
        lockCover = null
    }

    private fun uncoverWhenDrawn() {
        if (lockCover == null) return
        val current = ++lockCovers
        // A page that does not answer must not stay covered.
        root.postDelayed({ if (current == lockCovers) uncover() }, lockCoverLimitMs)
        awaitVisiblePage(current)
    }

    private fun awaitVisiblePage(current: Long) {
        if (current != lockCovers || isDestroyed) return
        webView.evaluateJavascript("document.visibilityState") { state ->
            if (current != lockCovers || isDestroyed) return@evaluateJavascript
            if (state != "\"visible\"") root.postOnAnimation { awaitVisiblePage(current) }
            else webView.postVisualStateCallback(current, object : WebView.VisualStateCallback() {
                override fun onComplete(id: Long) {
                    // Ready for the next drawing, not yet on the screen.
                    root.postOnAnimation { root.postOnAnimation { if (id == lockCovers) uncover() } }
                }
            })
        }
    }

    private fun hidePreview(hidden: Boolean) {
        lockEnabled = hidden
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) setRecentsScreenshotEnabled(!hidden)
    }

    // The theme chosen in Nummo ("Chiaro", "Scuro", "Sistema") becomes the app's own night mode, which Android keeps and uses for the
    // next splash, drawn before any code of the app runs (values, values-night). AUTO = no choice of the app: the system's theme.
    // The activity handles the change itself (`uiMode` in the manifest), so the page is not reloaded.
    fun setThemeMode(mode: String) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
        val night = when (mode) {
            "light" -> UiModeManager.MODE_NIGHT_NO
            "dark" -> UiModeManager.MODE_NIGHT_YES
            "system" -> UiModeManager.MODE_NIGHT_AUTO
            else -> return
        }
        getSystemService(UiModeManager::class.java)?.setApplicationNightMode(night)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configure(view: WebView) {
        view.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            setSupportMultipleWindows(false)
            javaScriptCanOpenWindowsAutomatically = false
            userAgentString += " NummoBridge/1 NummoFile/1 NummoSave/1 NummoSpeech/1 NummoSpeech/2 NummoAudio/1"
            // The viewport tag is honoured (0.3.14): the page sets it for "Scala dell'interfaccia" (theme/uiScale.ts).
            useWideViewPort = true
            loadWithOverviewMode = false
        }
        view.isHapticFeedbackEnabled = true
        view.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (isOurs(request.url)) return false
                if (request.isForMainFrame) openOutside(request.url)
                return true
            }

            // A new page (load, reload) asks for the keyboard transitions again: an older bundle never does.
            override fun onPageStarted(view: WebView, url: String?, favicon: android.graphics.Bitmap?) {
                imeTransitions = false
                setImeEager(false)
                backdrop.clear()
                dictation.cancel()
                if (returning) {
                    returning = false
                    root.requestApplyInsets()
                }
            }

            override fun onPageCommitVisible(view: WebView, url: String?) {
                pageVisible = true
                sendTopInset()
            }

            override fun onPageFinished(view: WebView, url: String?) {
                sendOpenedNotification()
                sendOpenedInvitation()
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                root.removeView(view)
                view.destroy()
                recreate()
                return true
            }
        }
        view.webChromeClient = object : WebChromeClient() {
            // The requesting frame's URL comes from WebView. A URL provided in the JSON is never an origin check.
            override fun onJsPrompt(view: WebView, url: String, message: String, defaultValue: String?, result: JsPromptResult): Boolean {
                if (!message.startsWith(bridgePrefix)) return false
                if (!isOurs(Uri.parse(url)) || !hasTrustedPage() || isDestroyed) {
                    result.cancel()
                    return true
                }
                bridgeCalls.execute {
                    val response = runCatching { bridge.dispatch(message.removePrefix(bridgePrefix), defaultValue) }.getOrNull()
                    runOnUiThread {
                        if (response != null && hasTrustedPage() && !isDestroyed) result.confirm(response)
                        else result.cancel()
                    }
                }
                return true
            }

            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                return try {
                    awayForResult = true
                    startActivityForResult(chooserIntent(params), requestFile)
                    true
                } catch (_: ActivityNotFoundException) {
                    awayForResult = false
                    fileCallback = null
                    false
                }
            }

            // Only the camera, only for the site: the receipt photo of the scan dialog.
            override fun onPermissionRequest(request: PermissionRequest) {
                // The camera of the scans or the microphone of the frequency visualiser (NummoAudio/1), one at a time.
                val resource = request.resources.singleOrNull()
                val (permission, code) = when (resource) {
                    PermissionRequest.RESOURCE_VIDEO_CAPTURE -> Manifest.permission.CAMERA to requestCamera
                    PermissionRequest.RESOURCE_AUDIO_CAPTURE -> Manifest.permission.RECORD_AUDIO to requestPageMicrophone
                    else -> null to 0
                }
                if (!isOurs(request.origin) || permission == null) {
                    request.deny()
                    return
                }
                if (checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(arrayOf(resource))
                    return
                }
                captureRequest?.deny()
                captureRequest = request
                awayForResult = true
                requestPermissions(arrayOf(permission), code)
            }

            override fun onPermissionRequestCanceled(request: PermissionRequest) {
                if (captureRequest == request) captureRequest = null
            }
        }
    }

    // A notification tapped with the app closed: the page starts on that reminder (`?notifica=…&dal=…&al=…`, read by
    // src/services/pushNotifications.ts as for the service worker's new window).
    private fun startUrl(intent: Intent?): String {
        invitation(intent)?.let { return home.buildUpon().path("/join").encodedFragment(it).build().toString() }
        val kind = intent?.getStringExtra("notifica") ?: return home.toString()
        val builder = home.buildUpon().appendQueryParameter("notifica", kind)
        val from = intent.getStringExtra("dal")
        val to = intent.getStringExtra("al")
        if (from != null && to != null) builder.appendQueryParameter("dal", from).appendQueryParameter("al", to)
        return builder.build().toString()
    }

    // The invitation of a synced group, from a link or a QR code (the intent filter of the manifest). Any app can send an intent here: only
    // the part after `#` is taken, and only from this site's `/join`; the page checks it and asks before doing anything. Reopened from the
    // recent apps, Android repeats the old intent: that one is not an invitation again.
    private fun invitation(intent: Intent?): String? {
        if (intent?.action != Intent.ACTION_VIEW || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return null
        val uri = intent.data ?: return null
        return uri.encodedFragment?.takeIf { isOurs(uri) && uri.path == "/join" && it.startsWith("join=") && it.length <= 2000 }
    }

    // …and with the app open: the page is told directly (as the service worker's message to an open window).
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        invitation(intent)?.let {
            openedInvitation = it
            sendOpenedInvitation()
            return
        }
        val kind = intent.getStringExtra("notifica") ?: return
        val args = listOf(kind, intent.getStringExtra("dal"), intent.getStringExtra("al"))
            .joinToString(", ") { if (it == null) "null" else JSONObject.quote(it) }
        openedNotification = args
        sendOpenedNotification()
    }

    // After Android has ended the app in the background, the tap restores the page and arrives before it is ready: the destination waits
    // here until the page has taken it (onPageFinished asks again).
    private fun sendOpenedNotification() {
        val args = openedNotification ?: return
        if (isDestroyed || !hasTrustedPage()) return
        webView.evaluateJavascript("!!window.nummoNotificationOpened&&(window.nummoNotificationOpened($args),true)") {
            if (it == "true" && openedNotification == args) openedNotification = null
        }
    }

    // The same wait for an invitation. The page only changes its hash: no reload, so drafts stay. Emptied first, or the same link opened
    // twice would change nothing.
    private fun sendOpenedInvitation() {
        val fragment = openedInvitation ?: return
        if (isDestroyed || !hasTrustedPage()) return
        openedInvitation = null
        webView.evaluateJavascript("location.hash='';location.hash=${JSONObject.quote(fragment)}", null)
    }

    fun notificationStatus(): String {
        val enabled = Reminders.enabled(this)
        val permitted = Reminders.permitted(this)
        val granted = Reminders.granted(this)
        // Refused for good: asked before, not granted, and Android would not show its dialog again.
        val refused = Reminders.needsPermission() && !granted &&
            getSharedPreferences(barsPreferences, MODE_PRIVATE).getBoolean("notificationsAsked", false) &&
            !shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)
        return when {
            enabled && permitted -> "active"
            enabled || refused || (granted && !permitted) -> "denied"
            else -> "off"
        }
    }

    fun requestNotifications(id: String) {
        if (Reminders.granted(this)) {
            Reminders.setEnabled(this, true)
            deliver(id, if (Reminders.permitted(this)) "ok" else "unavailable")
            return
        }
        notificationRequest?.let { deliver(it, "cancelled") }
        notificationRequest = id
        getSharedPreferences(barsPreferences, MODE_PRIVATE).edit().putBoolean("notificationsAsked", true).apply()
        awayForResult = true
        requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), requestNotifications)
    }

    // "Install unknown apps" for Nummo (updates, Updater.kt): Android's own settings page; ok if allowed on the way back.
    fun allowUpdateInstalls(id: String) {
        if (packageManager.canRequestPackageInstalls()) { deliver(id, "ok"); return }
        installPermissionRequest?.let { deliver(it, "cancelled") }
        installPermissionRequest = id
        try {
            awayForResult = true
            startActivityForResult(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName")), requestInstallPermission)
        } catch (_: ActivityNotFoundException) {
            awayForResult = false
            installPermissionRequest = null
            deliver(id, "unavailable")
        }
    }

    // Android's confirmation of an update (PackageInstaller), in front of the app: the page stays "visible" meanwhile.
    fun showInstallConfirmation(confirmation: Intent) {
        try {
            awayForResult = true
            startActivityForResult(confirmation, requestInstall)
        } catch (_: ActivityNotFoundException) {
            awayForResult = false
        }
    }

    fun openNotificationSettings() {
        try {
            startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
        } catch (_: ActivityNotFoundException) { /* no settings screen: nothing to open */ }
    }

    private fun isOurs(uri: Uri): Boolean {
        fun port(address: Uri) = if (address.port >= 0) address.port else if (address.scheme == "https") 443 else 80
        return uri.scheme in setOf("http", "https") && uri.scheme == home.scheme &&
            uri.host != null && uri.host.equals(home.host, ignoreCase = true) && port(uri) == port(home)
    }

    private fun hasTrustedPage() = webView.url?.let { isOurs(Uri.parse(it)) } == true

    fun sendBridgeEvent(script: String) {
        if (!isDestroyed && hasTrustedPage()) webView.evaluateJavascript(script, null)
    }

    private fun openOutside(uri: Uri) {
        if (uri.scheme !in setOf("http", "https", "mailto", "tel")) return
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(this, R.string.no_app_for_link, Toast.LENGTH_SHORT).show()
        }
    }

    // Status and navigation bars: the page's background behind them, icons dark on a light colour and light on a dark one.
    fun applyBars(color: Int, dark: Boolean) {
        root.setBackgroundColor(color)
        webView.setBackgroundColor(color)
        val light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
        window.insetsController?.setSystemBarsAppearance(if (dark) 0 else light, light)
    }

    // The next start paints the last colour before the page loads.
    fun saveBars(color: Int, dark: Boolean) {
        getSharedPreferences(barsPreferences, MODE_PRIVATE).edit().putInt("color", color).putBoolean("dark", dark).apply()
    }

    // Android files a .csv under different types (Downloads: text/comma-separated-values), and the system's picker greys out what does not
    // match: a request for CSV accepts all of them. The page checks the content.
    private fun chooserIntent(params: WebChromeClient.FileChooserParams): Intent {
        val intent = params.createIntent()
        val csv = params.acceptTypes.orEmpty().any { type -> type.split(',').any { it.trim().lowercase() in setOf(".csv", "text/csv", "text/comma-separated-values") } }
        return if (!csv) intent else intent.setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES, csvTypes)
    }

    // "Save as" sheet of the system (local folders, Drive…); the content is written once a place is chosen.
    fun saveFile(name: String, mime: String, bytes: ByteArray, id: String?) {
        pendingSave?.let { deliver(it, "cancelled") }
        pendingSave = id
        pendingFile = bytes
        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(mime)
            .putExtra(Intent.EXTRA_TITLE, name)
        try {
            awayForResult = true
            startActivityForResult(intent, requestSave)
        } catch (_: ActivityNotFoundException) {
            awayForResult = false
            pendingFile = null
            pendingSave = null
            Toast.makeText(this, R.string.file_not_saved, Toast.LENGTH_LONG).show()
            if (id != null) deliver(id, "unavailable")
        }
    }

    private fun writeFile(uri: Uri, bytes: ByteArray, id: String?) {
        Thread {
            val saved = runCatching { contentResolver.openOutputStream(uri, "wt")!!.use { it.write(bytes) } }.isSuccess
            runOnUiThread {
                Toast.makeText(this, if (saved) R.string.file_saved else R.string.file_not_saved, Toast.LENGTH_SHORT).show()
                if (id != null) deliver(id, if (saved) "ok" else "error")
            }
        }.start()
    }

    // Dictation without a window of its own (NummoSpeech/2, Dictation.kt). The microphone is asked the first time.
    private val dictation = Dictation(this)
    private var dictationRequest: Pair<String, String>? = null

    fun startDictation(id: String, language: String) {
        if (awayForResult) { deliver(id, "unavailable"); return }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) { dictation.start(id, language); return }
        dictationRequest = id to language
        awayForResult = true
        requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), requestMicrophone)
    }

    fun endDictation(id: String, keep: Boolean) {
        if (dictationRequest?.first == id) dictationRequest = null
        if (keep) dictation.stop(id) else dictation.cancel(id)
    }

    // Google's window, for the pages before NummoSpeech/2.
    private var speechId: String? = null

    fun dictate(id: String, language: String) {
        if (speechId != null || awayForResult) { deliver(id, "unavailable"); return }
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        speechId = id
        awayForResult = true
        try {
            startActivityForResult(intent, requestSpeech)
        } catch (_: RuntimeException) {
            speechId = null
            awayForResult = false
            deliver(id, "unavailable")
        }
    }

    // Answer to a request of the page (NummoBridge.authenticate, googleSignIn), with an optional value (the ID token).
    fun deliver(id: String, outcome: String, value: String? = null) {
        val extra = if (value == null) "" else ", ${JSONObject.quote(value)}"
        sendBridgeEvent("window.nummoAndroidResult && window.nummoAndroidResult(${JSONObject.quote(id)}, ${JSONObject.quote(outcome)}$extra)")
    }

    @Deprecated("Activity result API of the platform")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        awayForResult = false
        when (requestCode) {
            requestSpeech -> {
                val id = speechId ?: return
                speechId = null
                val result = data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
                when {
                    resultCode == RESULT_CANCELED -> deliver(id, "cancelled")
                    resultCode != RESULT_OK || result.isNullOrBlank() || result.length > 4000 -> deliver(id, "error")
                    else -> deliver(id, "ok", result)
                }
            }
            requestFile -> {
                fileCallback?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data))
                fileCallback = null
            }
            requestSave -> {
                val bytes = pendingFile
                val id = pendingSave
                pendingFile = null
                pendingSave = null
                val uri = data?.data
                if (resultCode == RESULT_OK && uri != null && bytes != null) writeFile(uri, bytes, id)
                else if (id != null) deliver(id, "cancelled")
            }
            requestInstallPermission -> {
                val id = installPermissionRequest
                installPermissionRequest = null
                if (id != null) deliver(id, if (packageManager.canRequestPackageInstalls()) "ok" else "cancelled")
            }
            // The installer's answer comes through UpdateReceiver; here only the page's "visible" state ends.
            requestInstall -> Unit
            else -> @Suppress("DEPRECATION") super.onActivityResult(requestCode, resultCode, data)
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        if (requestCode == requestNotifications) {
            awayForResult = false
            val id = notificationRequest ?: return
            notificationRequest = null
            val granted = grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED
            if (granted) Reminders.setEnabled(this, true)
            deliver(id, when {
                granted -> "ok"
                shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS) -> "cancelled"
                else -> "unavailable"
            })
            return
        }
        if (requestCode == requestMicrophone) {
            awayForResult = false
            val (id, language) = dictationRequest ?: return
            dictationRequest = null
            if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) dictation.start(id, language) else deliver(id, "error", "permission")
            return
        }
        if (requestCode != requestCamera && requestCode != requestPageMicrophone) return super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        awayForResult = false
        val request = captureRequest ?: return
        captureRequest = null
        if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) request.grant(request.resources)
        else request.deny()
    }

    // Back: the page decides (window.nummoBack, theme/backStack.ts): it closes the topmost open layer (overlay, detail, page)
    // and answers true. Not the WebView's history, whose guard entry may be missing at that moment (just after a Back, while
    // it moves forward again) and then made Back leave the app. With nothing to close the app goes to the background.
    // A page without the function (an older bundle) falls back to the WebView's history. Android 13+ asks for a callback
    // registered for the activity's life; Android 12 and earlier use onBackPressed.
    private fun handleBack() {
        webView.evaluateJavascript("(window.nummoBack ? window.nummoBack() : false) === true") { handled ->
            if (handled == "true") return@evaluateJavascript
            if (webView.canGoBack()) webView.goBack() else moveTaskToBack(true)
        }
    }

    private fun registerBack() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
        val callback = OnBackInvokedCallback { handleBack() }
        onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, callback)
        backCallback = callback
    }

    // Android 13+ already registers an OnBackInvokedCallback in registerBack.
    @SuppressLint("GestureBackNavigation")
    @Deprecated("Android 12 and earlier; Android 13+ uses registerBack")
    override fun onBackPressed() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) @Suppress("DEPRECATION") super.onBackPressed() else handleBack()
    }

    // A new WebView starts from the system's font size; the activity handles `fontScale` itself (manifest), so a change made while
    // the app is open is passed on here. Same value as Android's own: the page looks the same as after a restart.
    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        val zoom = (newConfig.fontScale * 100).roundToInt()
        if (webView.settings.textZoom != zoom) webView.settings.textZoom = zoom
    }

    override fun onPause() {
        super.onPause()
        dictation.leave()
        if (!awayForResult && !bridge.authenticating) webView.onPause()
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
        uncoverWhenDrawn()
        settleReturn()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onStop() {
        super.onStop()
        leaveWithKeyboard()
        coverForLock()
    }

    override fun onDestroy() {
        dictation.cancel()
        backdrop.clear()
        Updater.detach(this)
        bridgeCalls.shutdownNow()
        root.removeView(webView)
        webView.destroy()
        super.onDestroy()
    }

    private companion object {
        val csvTypes = arrayOf("text/csv", "text/comma-separated-values", "text/plain")
        const val requestFile = 1
        const val requestSave = 2
        const val requestCamera = 3
        const val requestNotifications = 4
        const val requestInstallPermission = 5
        const val requestInstall = 6
        const val requestSpeech = 7
        const val requestMicrophone = 8
        const val requestPageMicrophone = 9
        const val barsPreferences = "systemBars"
        const val earlyGrowthLimitMs = 1000L
        const val returnSettleMs = 150L
        // Meanwhile the WebView is whole under the keyboard. Too short, and a busy page has no picture (23 December: 600 ms).
        const val returnLimitMs = 2500L
        const val lockCoverLimitMs = 2000L
        const val splashLimitMs = 1500L
        const val splashFadeMs = 180L
        const val bridgePrefix = "nummo-bridge-v1:"
        const val imeEasingSteps = 24
    }
}
