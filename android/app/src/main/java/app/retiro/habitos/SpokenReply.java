package app.retiro.habitos;

import android.app.Activity;
import android.speech.tts.TextToSpeech;
import android.speech.tts.Voice;
import java.util.Set;
import java.util.function.Consumer;

final class SpokenReply {
    private final Activity activity;
    private final Consumer<String> unavailable;
    private TextToSpeech engine;
    private boolean ready;
    private String pendingId, pendingText;

    SpokenReply(Activity activity, Consumer<String> unavailable) {
        this.activity = activity;
        this.unavailable = unavailable;
    }

    void speak(String id, String text) {
        pendingId = id;
        pendingText = text;
        if (engine == null) {
            engine = new TextToSpeech(activity, status -> activity.getMainExecutor().execute(() -> {
                if (engine == null || activity.isDestroyed()) return;
                ready = status == TextToSpeech.SUCCESS && choosePortugueseVoice();
                if (ready) playPending();
                else {
                    if (pendingId != null) unavailable.accept(pendingId);
                    close();
                }
            }));
        } else if (ready) playPending();
    }

    private boolean choosePortugueseVoice() {
        Set<Voice> voices = engine.getVoices();
        if (voices == null) return false;
        Voice best = null;
        for (Voice voice : voices) {
            if (!"pt".equals(voice.getLocale().getLanguage()) || voice.isNetworkConnectionRequired()
                    || (voice.getFeatures() != null && voice.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED))) continue;
            if (best == null || score(voice) > score(best)) best = voice;
        }
        return best != null && engine.setVoice(best) == TextToSpeech.SUCCESS;
    }

    private int score(Voice voice) {
        return voice.getQuality() + ("BR".equals(voice.getLocale().getCountry()) ? 1000 : 0);
    }

    private void playPending() {
        if (pendingId == null) return;
        if (engine.speak(pendingText, TextToSpeech.QUEUE_FLUSH, null, pendingId) == TextToSpeech.ERROR)
            unavailable.accept(pendingId);
        pendingId = pendingText = null;
    }

    void stop() {
        pendingId = pendingText = null;
        if (ready) engine.stop();
    }

    void close() {
        stop();
        if (engine != null) engine.shutdown();
        engine = null;
        ready = false;
    }
}
