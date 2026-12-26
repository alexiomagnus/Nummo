package app.nummo.android

import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import org.json.JSONObject

// Dictation drawn by the page (1.0.19, on request, in place of Google's window): the device's speech service listens and the
// page shows the words and the wave. Nummo gets text only: no audio is kept. Main thread only, one dictation at a time.
// It goes on through the pauses until stop() (1.0.20, on request). Android 13+ asks the service for one session made of segments;
// a service that closes at a pause anyway is started again, and `said` holds the sentences already closed.
class Dictation(private val activity: MainActivity) {
    private var recognizer: SpeechRecognizer? = null
    private var id: String? = null
    private var language = ""
    private var said = ""
    private var partial = ""
    private var ending = false
    // The service is listening, or about to answer: false in the moment between two sessions.
    private var open = false
    private var segmented = false
    // The callbacks of a session replaced meanwhile are ignored.
    private var session = 0
    private var startedAt = 0L
    private var failures = 0
    private var levelAt = 0L
    private val handler = Handler(Looper.getMainLooper())
    // Some services never answer after stopListening: what was heard so far is the result then.
    private val giveUp = Runnable { finish("ok", heard()) }
    private val again = Runnable { listen() }

    val active get() = id != null

    fun start(request: String, language: String) {
        cancel()
        if (!SpeechRecognizer.isRecognitionAvailable(activity)) { activity.deliver(request, "unavailable"); return }
        id = request
        this.language = language
        said = ""
        partial = ""
        ending = false
        failures = 0
        segmented = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
        listen()
    }

    private fun listen() {
        if (!active) return
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
        if (segmented && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) intent
            .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, silenceMs)
            .putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS)
        session += 1
        startedAt = SystemClock.elapsedRealtime()
        try {
            val service = recognizer ?: SpeechRecognizer.createSpeechRecognizer(activity).also { recognizer = it }
            service.setRecognitionListener(Listener(session))
            open = true
            service.startListening(intent)
        } catch (_: RuntimeException) {
            if (heard().isNotBlank()) finish("ok", heard()) else finish("unavailable")
        }
    }

    private fun heard() = listOf(said, partial).filter { it.isNotBlank() }.joinToString(" ").take(maxLength)

    private fun close(text: String) {
        said = listOf(said, text.ifBlank { partial }.trim()).filter { it.isNotBlank() }.joinToString(" ").take(maxLength)
        partial = ""
    }

    // The service closed at a pause: listen again, unless "Fine" was pressed or the text is as long as it can be.
    private fun goOn() {
        open = false
        if (ending || said.length >= maxLength) { finish("ok", said); return }
        failures = if (SystemClock.elapsedRealtime() - startedAt < tooSoonMs) failures + 1 else 0
        if (failures >= maxFailures) { if (said.isNotBlank()) finish("ok", said) else finish("error", "service"); return }
        handler.postDelayed(again, restartMs)
    }

    // "Fine": the service closes the sentence and answers with the whole of it.
    fun stop(request: String) {
        if (request != id || ending) return
        ending = true
        if (!open) { finish("ok", heard()); return }
        runCatching { recognizer?.stopListening() }
        handler.postDelayed(giveUp, answerLimitMs)
    }

    // "Annulla", or a page that is gone: no answer.
    fun cancel(request: String? = id) {
        if (request == id) release()
    }

    // The app leaves the screen: the microphone closes at once, what was heard stays.
    fun leave() {
        if (active) finish("ok", heard())
    }

    private fun finish(outcome: String, value: String? = null) {
        val request = id ?: return
        release()
        activity.deliver(request, outcome, value)
    }

    private fun release() {
        handler.removeCallbacks(giveUp)
        handler.removeCallbacks(again)
        id = null
        open = false
        dropService()
    }

    private fun dropService() {
        session += 1
        val old = recognizer ?: return
        recognizer = null
        runCatching { old.cancel() }
        runCatching { old.destroy() }
    }

    private inner class Listener(private val own: Int) : RecognitionListener {
        private val current get() = active && own == session

        private fun textOf(results: Bundle?) =
            results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty().take(maxLength)

        private fun event(kind: String, value: String) {
            activity.sendBridgeEvent("window.nummoAndroidSpeech && window.nummoAndroidSpeech(${JSONObject.quote(id ?: return)}, '$kind', $value)")
        }

        override fun onPartialResults(partialResults: Bundle?) {
            val text = textOf(partialResults)
            if (!current || text.isBlank()) return
            partial = text
            event("text", JSONObject.quote(heard()))
        }

        override fun onRmsChanged(rmsdB: Float) {
            val now = SystemClock.elapsedRealtime()
            if (!current || !rmsdB.isFinite() || now - levelAt < levelEveryMs) return
            levelAt = now
            // About -2 dB in silence, 10 dB for a voice close by.
            event("level", ((rmsdB + 2f) / 12f).coerceIn(0f, 1f).toString())
        }

        override fun onSegmentResults(segmentResults: Bundle) {
            if (!current) return
            close(textOf(segmentResults))
            event("text", JSONObject.quote(said))
        }

        override fun onEndOfSegmentedSession() {
            if (!current) return
            close("")
            goOn()
        }

        override fun onResults(results: Bundle?) {
            if (!current) return
            close(textOf(results))
            event("text", JSONObject.quote(said))
            goOn()
        }

        override fun onError(error: Int) {
            if (!current) return
            when (error) {
                SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> finish("error", "permission")
                // Only a pause.
                SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> { close(""); goOn() }
                // The service is not free yet, or does not take the segments: a new one, without them.
                SpeechRecognizer.ERROR_RECOGNIZER_BUSY, SpeechRecognizer.ERROR_CLIENT -> {
                    segmented = false
                    dropService()
                    close("")
                    goOn()
                }
                // Words already on the screen are not lost for a dropped connection.
                else -> if (heard().isNotBlank()) finish("ok", heard()) else finish("error", "service")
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
        const val restartMs = 80L
        // Sessions that end as soon as they start: after a few the service is not working.
        const val tooSoonMs = 700L
        const val maxFailures = 4
        const val silenceMs = 60_000
        const val maxLength = 4000
    }
}
