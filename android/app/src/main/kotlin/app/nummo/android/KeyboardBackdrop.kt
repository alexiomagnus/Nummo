package app.nummo.android

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.ColorFilter
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.drawable.Drawable
import android.os.Handler
import android.os.Looper
import android.view.PixelCopy
import android.view.ViewGroup
import android.view.Window
import android.webkit.WebView

// The page as it was behind the keyboard, shown for the few frames the WebView needs to draw the part it gets back when the keyboard
// closes (docs/android-tastiera.md). Taken when the keyboard has finished opening and the WebView is still whole: the keyboard is a
// window of its own and is never in the picture. In memory only, dropped as soon as the keyboard is closed or the app is left.
class KeyboardBackdrop(private val window: Window, private val root: ViewGroup, private val webView: WebView) {
    private val handler = Handler(Looper.getMainLooper())
    private var picture: Bitmap? = null
    private var shown: Strip? = null
    // Discards the answers of an earlier copy or an earlier closing.
    private var copies = 0
    private var closings = 0L
    private val giveUp = Runnable { hide() }

    // `done` runs once, also when the copy fails or takes too long: the WebView shrinks only then.
    fun capture(keyboard: Int, done: () -> Unit) {
        clear()
        val copy = copies
        var waiting = true
        val finish = { if (waiting) { waiting = false; done() } }
        // Some more than the keyboard: it can grow while open (suggestions, another layout).
        val height = minOf(root.height, keyboard + (extraDp * root.resources.displayMetrics.density).toInt())
        if (height <= 0 || root.width <= 0) { finish(); return }
        try {
            val bitmap = Bitmap.createBitmap(root.width, height, Bitmap.Config.ARGB_8888)
            val place = IntArray(2).also(root::getLocationInWindow)
            val area = Rect(place[0], place[1] + root.height - height, place[0] + root.width, place[1] + root.height)
            PixelCopy.request(window, area, bitmap, { result ->
                if (result == PixelCopy.SUCCESS && waiting && copy == copies) picture = bitmap.apply { prepareToDraw() }
                finish()
            }, handler)
            handler.postDelayed({ finish() }, copyLimitMs)
        } catch (_: IllegalArgumentException) {
            finish() // no surface to copy from
        } catch (_: OutOfMemoryError) {
            finish()
        }
    }

    // Right before the WebView grows by `height`: covers the new part until the WebView can draw it.
    fun show(height: Int) {
        val bitmap = picture ?: return
        if (height <= 0 || bitmap.width != root.width) return
        hide()
        val strip = Strip(bitmap, root.height - bitmap.height).apply { setBounds(0, root.height - height, root.width, root.height) }
        shown = strip
        root.overlay.add(strip)
        handler.postDelayed(giveUp, showLimitMs)
        awaitDrawing(++closings)
    }

    // Two steps, as a busy page takes its new height late and the WebView would confirm the drawing of the old one: the page has the
    // height the layout gave the WebView, then that is ready to be drawn. `giveUp` ends the wait in any case.
    private fun awaitDrawing(closing: Long) {
        root.post {
            if (closing != closings) return@post
            webView.evaluateJavascript("window.innerHeight") { value ->
                if (closing != closings) return@evaluateJavascript
                val expected = webView.height / root.resources.displayMetrics.density
                if ((value?.toFloatOrNull() ?: 0f) < expected - 2) root.postOnAnimation { awaitDrawing(closing) }
                else webView.postVisualStateCallback(closing, object : WebView.VisualStateCallback() {
                    override fun onComplete(id: Long) {
                        // Ready for the next drawing, not yet on the screen.
                        root.postOnAnimation { root.postOnAnimation { if (id == closings) hide() } }
                    }
                })
            }
        }
    }

    fun hide() {
        handler.removeCallbacks(giveUp)
        closings++
        shown?.let(root.overlay::remove)
        shown = null
    }

    // The keyboard is closed: the strip, if still there, keeps its own reference until the WebView has drawn.
    fun release() {
        copies++
        picture = null
    }

    fun clear() {
        hide()
        release()
    }

    private class Strip(private val bitmap: Bitmap, private val top: Int) : Drawable() {
        override fun draw(canvas: Canvas) {
            val saved = canvas.save()
            canvas.clipRect(bounds)
            canvas.drawBitmap(bitmap, 0f, top.toFloat(), null)
            canvas.restoreToCount(saved)
        }
        override fun setAlpha(alpha: Int) = Unit
        override fun setColorFilter(filter: ColorFilter?) = Unit
        @Deprecated("Deprecated in Java")
        override fun getOpacity(): Int = PixelFormat.OPAQUE
    }

    private companion object {
        const val extraDp = 64
        const val copyLimitMs = 200L
        // Longer than earlyGrowthLimitMs: with a busy page Android closes the keyboard late, and the strip must still be there.
        const val showLimitMs = 1500L
    }
}
