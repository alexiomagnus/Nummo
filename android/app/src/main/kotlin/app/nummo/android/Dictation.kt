package app.nummo.android

import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import org.json.JSONObject

// Dictation drawn by the page (1.0.19, on request, in place of Google's window): the device's speech service listens and the
// page shows the words and the wave. It ends by itself at a pause, or with stop(). Nummo gets text only: no audio is kept.
// Main thread only. One session at a time.
class Dictation(private val activity: MainActivity) {
    private var recognizer: SpeechRecognizer? = null
    private var id: String? = null
    private var heard = ""
    private var ending = false
    private var levelAt = 0L
    private val handler = Handler(Looper.getMainLooper())
    // Some services never answer after stopListening: what was heard so far is the result then.
    private val giveUp = Runnable { finish("ok", heard) }

    val active get() = id != null

    fun start(request: String, language: String) {
        cancel()
        if (!SpeechRecognizer.isRecognitionAvailable(activity)) { activity.deliver(request, "unavailable"); return }
        id = request
        heard = ""
        ending = false
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
        try {
            recognizer = SpeechRecognizer.createSpeechRecognizer(activity).also {
                it.setRecognitionListener(Listener(request))
                it.startListening(intent)
            }
        } catch (_: RuntimeException) {
            finish("unavailable")
        }
    }

    // "Fine": the service closes the sentence and answers with the whole of it.
    fun stop(request: String) {
        if (request != id || ending) return
        ending = true
        runCatching { recognizer?.stopListening() }
        handler.postDelayed(giveUp, answerLimitMs)
    }

    // "Annulla", or a page that is gone: no answer.
    fun cancel(request: String? = id) {
        if (request == id) release()
    }

    // The app leaves the screen: the microphone closes at once, what was heard stays.
    fun leave() {
        if (active) finish("ok", heard)
    }

    private fun finish(outcome: String, value: String? = null) {
        val request = id ?: return
        release()
        activity.deliver(request, outcome, value)
    }

    private fun release() {
        handler.removeCallbacks(giveUp)
        id = null
        val old = recognizer ?: return
        recognizer = null
        runCatching { old.cancel() }
        runCatching { old.destroy() }
    }

    // A late call of a session already closed is ignored.
    private inner class Listener(private val request: String) : RecognitionListener {
        private val current get() = request == id

        private fun textOf(results: Bundle?) =
            results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty().take(maxLength)

        override fun onPartialResults(partialResults: Bundle?) {
            val text = textOf(partialResults)
            if (!current || text.isBlank()) return
            heard = text
            activity.sendBridgeEvent("window.nummoAndroidSpeech && window.nummoAndroidSpeech(${JSONObject.quote(request)}, 'text', ${JSONObject.quote(text)})")
        }

        override fun onRmsChanged(rmsdB: Float) {
            val now = System.currentTimeMillis()
            if (!current || !rmsdB.isFinite() || now - levelAt < levelEveryMs) return
            levelAt = now
            // About -2 dB in silence, 10 dB for a voice close by.
            val level = ((rmsdB + 2f) / 12f).coerceIn(0f, 1f)
            activity.sendBridgeEvent("window.nummoAndroidSpeech && window.nummoAndroidSpeech(${JSONObject.quote(request)}, 'level', $level)")
        }

        override fun onResults(results: Bundle?) {
            if (current) finish("ok", textOf(results).ifBlank { heard })
        }

        override fun onError(error: Int) {
            if (!current) return
            when {
                error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> finish("error", "permission")
                // Words already on the screen are not lost for a pause or a dropped connection.
                heard.isNotBlank() || error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> finish("ok", heard)
                else -> finish("error", "service")
            }
        }

        override fun onReadyForSpeech(params: Bundle?) {}
        override fun onBeginningOfSpeech() {}
        override fun onBufferReceived(buffer: ByteArray?) {}
        override fun onEndOfSpeech() {}
        override fun onEvent(eventType: Int, params: Bundle?) {}
    }

    private companion object {
        const val answerLimitMs = 3000L
        const val levelEveryMs = 60L
        const val maxLength = 4000
    }
}
