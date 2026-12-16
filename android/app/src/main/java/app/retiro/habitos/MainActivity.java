package app.retiro.habitos;

import android.app.Activity;
import android.app.NotificationManager;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.graphics.Insets;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.InsetDrawable;
import android.graphics.drawable.RippleDrawable;
import android.media.AudioManager;
import android.Manifest;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.*;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.TextView;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import java.util.concurrent.*;
import javax.crypto.Cipher;
import javax.crypto.spec.*;
import org.json.JSONObject;

public class MainActivity extends Activity {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final ExecutorService voiceWorker = Executors.newSingleThreadExecutor();
    private final ExecutorService widgetWorker = Executors.newSingleThreadExecutor();
    private PermissionRequest microphoneRequest;
    private String pendingNativeSpeechId;
    private SpeechRecognizer speechRecognizer;
    private SpokenReply spokenReply;
    private long lastLevelUpdate;
    private String listeningId;
    private Runnable speechTimeout;
    private boolean requestingSpeechPermission;
    private boolean pageReady, quickRequested, resumed;
    private static final int EXPORT_DIARY = 203, IMPORT_DIARY = 204;
    private String backupEvent, backupValue;
    private volatile String selectedDiary;
    private boolean recoveryVisible;
    private WebView web;
    private AppUpdates updates;
    private FrameLayout frame;
    private final ColorDrawable pageBackground = new ColorDrawable();
    private boolean darkPage;
    private Insets navigationButtons = Insets.NONE;
    private static final String ORIGIN = "https://appassets.androidplatform.net/";
    private static final Map<String, String> ASSETS = Map.ofEntries(
        Map.entry("index.html", "text/html"),
        Map.entry("style.css", "text/css"),
        Map.entry("themes.css", "text/css"),
        Map.entry("system.css", "text/css"),
        Map.entry("voice.css", "text/css"),
        Map.entry("feedback.css", "text/css"),
        Map.entry("prism.js", "application/javascript"),
        Map.entry("prism.css", "text/css"),
        Map.entry("glass.js", "application/javascript"),
        Map.entry("studio.js", "application/javascript"),
        Map.entry("habit-appearance.css", "text/css"),
        Map.entry("glass.css", "text/css"),
        Map.entry("studio.css", "text/css"),
        Map.entry("monk-week.css", "text/css"),
        Map.entry("feedback.js", "application/javascript"),
        Map.entry("monk-week.js", "application/javascript"),
        Map.entry("assets/feedback/pixel.wav", "audio/wav"),
        Map.entry("assets/feedback/orbit.wav", "audio/wav"),
        Map.entry("assets/feedback/brisa.wav", "audio/wav"),
        Map.entry("assets/feedback/kintsugi.wav", "audio/wav"),
        Map.entry("assets/feedback/aurora.wav", "audio/wav"),
        Map.entry("cloud.js", "application/javascript"),
        Map.entry("reminders.js", "application/javascript"),
        Map.entry("statistics.js", "application/javascript"),
        Map.entry("updates.js", "application/javascript"),
        Map.entry("app.js", "application/javascript"),
        Map.entry("backup.js", "application/javascript"),
        Map.entry("diary-storage.js", "application/javascript"),
        Map.entry("model.js", "application/javascript"),
        Map.entry("icons.js", "application/javascript"),
        Map.entry("voice-model.js", "application/javascript"),
        Map.entry("voice-orb.js", "application/javascript"),
        Map.entry("voice.js", "application/javascript"),
        Map.entry("theme.js", "application/javascript"),
        Map.entry("assets/monkey.png", "image/png")
    );

    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        quickRequested = state == null ? VoiceWidget.isVoiceIntent(this, getIntent()) : state.getBoolean("quickRequested");
        frame = new FrameLayout(this);
        boolean dark = isSystemDark();
        // With three-button navigation, some system launchers tint the controls
        // from the device theme even when the app uses a different appearance.
        getWindow().setBackgroundDrawable(new ColorDrawable(dark ? 0xFF111116 : 0xFFF6F5F8));
        // Keep the frame in charge of insets across recreation and accessibility changes.
        getWindow().setDecorFitsSystemWindows(false);
        getWindow().setNavigationBarContrastEnforced(false);
        frame.setBackground(new InsetDrawable(pageBackground, 0));
        setContentView(frame);
        frame.setOnApplyWindowInsetsListener((view, insets) -> {
            Insets buttons = Insets.min(insets.getInsets(WindowInsets.Type.navigationBars()),
                    insets.getInsets(WindowInsets.Type.tappableElement()));
            if (!navigationButtons.equals(buttons)) {
                navigationButtons = buttons;
                view.setBackground(new InsetDrawable(pageBackground, buttons.left, 0, buttons.right, buttons.bottom));
                updateBarIcons();
            }
            Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return insets;
        });
        if (state != null && state.getBoolean("recoveryVisible")) {
            showRecovery();
            return;
        }
        web = new WebView(this);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        if (isEmulator()) {
            web.setLayerType(View.LAYER_TYPE_SOFTWARE, null);
        }
        frame.addView(web);
        applyAppearance(dark, dark ? 0xFF111116 : 0xFFF6F5F8);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.addJavascriptInterface(new Bridge(), "AndroidRetiro");
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                if (!"https://appassets.androidplatform.net".equals(request.getOrigin().toString().replaceAll("/$", "")) ||
                        !Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
                    request.deny();
                    return;
                }
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                    return;
                }
                if (microphoneRequest != null) microphoneRequest.deny();
                microphoneRequest = request;
                requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 101);
            }

            @Override
            public void onPermissionRequestCanceled(PermissionRequest request) {
                if (microphoneRequest == request) microphoneRequest = null;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView v, String url) {
                if (v != web) return;
                pageReady = (ORIGIN + "index.html").equals(url);
                deliverBackup();
                launchQuick();
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                if (view == web) {
                    releasePage();
                    if (!isFinishing() && !isDestroyed()) showRecovery();
                }
                return true;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return true;
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                String url = r.getUrl().toString();
                if (!r.isForMainFrame() && url.equals("https://pmuyihfgnvgjkknbpwyy.supabase.co/rest/v1/rpc/monk_sync")) return null;
                if (url.startsWith(ORIGIN)) {
                    String file = url.substring(ORIGIN.length());
                    if (ASSETS.containsKey(file)) try {
                        return new WebResourceResponse(ASSETS.get(file), "UTF-8", getAssets().open(file));
                    } catch (IOException ignored) { }
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Missing", Collections.emptyMap(), null);
            }
        });
        updates = new AppUpdates(this, worker, (status, version) -> runWithPage(() ->
            web.evaluateJavascript("window.MonkUpdates?.receive(" + JSONObject.quote(status) + "," +
                JSONObject.quote(version) + ")", null)));
        web.loadUrl(ORIGIN + "index.html");
    }

    // A replacement page always belongs to a new Activity. Do not deliver old
    // bridge work (especially voice and sync responses) to the replacement.
    private void runWithPage(Runnable task) {
        runOnUiThread(() -> {
            if (web != null && !isDestroyed()) task.run();
        });
    }

    private void releasePage() {
        if (web == null) return;
        pageReady = quickRequested = false;
        pendingNativeSpeechId = null;
        microphoneRequest = null;
        selectedDiary = backupEvent = backupValue = null;
        releaseRecognizer();
        if (updates != null) updates.close();
        updates = null;
        WebView old = web;
        web = null;
        if (spokenReply != null) {
            spokenReply.close();
            spokenReply = null;
        }
        frame.removeView(old);
        old.destroy();
    }

    private void showRecovery() {
        recoveryVisible = true;
        WidgetTheme theme = WidgetTheme.current(this);
        int background = WidgetTheme.blendAlpha(theme.bg, 255);
        applyAppearance(theme.dark, background);
        View content = getLayoutInflater().inflate(R.layout.diary_recovery, frame, false);
        TextView title = content.findViewById(R.id.recovery_title);
        TextView message = content.findViewById(R.id.recovery_message);
        Button retry = content.findViewById(R.id.recovery_action);
        title.setTextColor(theme.ink);
        message.setTextColor(theme.ink);
        GradientDrawable fill = new GradientDrawable();
        fill.setCornerRadius(16 * getResources().getDisplayMetrics().density);
        fill.setColor(theme.actionText(background));
        retry.setBackgroundTintList(null);
        retry.setBackground(new RippleDrawable(
                ColorStateList.valueOf(WidgetTheme.blendAlpha(background, 56)), fill, null));
        retry.setTextColor(background);
        retry.setOnClickListener(button -> {
            button.setEnabled(false);
            recoveryVisible = false;
            recreate();
        });
        frame.addView(content);
        content.setAccessibilityPaneTitle(title.getText());
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] grants) {
        super.onRequestPermissionsResult(code, perms, grants);
        if (web == null) return;
        boolean granted = grants.length > 0 && grants[0] == PackageManager.PERMISSION_GRANTED;
        if (code == 103) {
            reminderPermission(granted);
        } else if (code == 101 && microphoneRequest != null) {
            if (granted) microphoneRequest.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            else microphoneRequest.deny();
            microphoneRequest = null;
        } else if (code == 102) {
            requestingSpeechPermission = false;
            if (pendingNativeSpeechId == null) return;
            String id = pendingNativeSpeechId;
            pendingNativeSpeechId = null;
            if (granted) startNativeSpeech(id);
            else deliverNativeSpeech(id, "{\"permissionDenied\":true}");
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        state.putBoolean("quickRequested", quickRequested);
        state.putBoolean("recoveryVisible", recoveryVisible);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        quickRequested = VoiceWidget.isVoiceIntent(this, intent);
        launchQuick();
    }

    @Override
    protected void onPostResume() {
        super.onPostResume();
        resumed = true;
        runWidgetTask(() -> ReminderReceiver.reconcile(getApplicationContext()));
        launchQuick();
    }

    @Override
    protected void onPause() {
        resumed = false;
        if (spokenReply != null) spokenReply.stop();
        super.onPause();
    }

    @Override
    protected void onStop() {
        if (listeningId != null) finishSpeech(listeningId, "error", "Gravação interrompida.");
        super.onStop();
    }

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) launchQuick();
    }

    private void launchQuick() {
        if (web != null && pageReady && quickRequested && resumed && hasWindowFocus()) {
            quickRequested = false;
            web.evaluateJavascript("openVoice(true)", null);
        }
    }

    private void deliverNativeSpeech(String id, String jsonPayload) {
        final String js = "window.finishAndroidNativeSpeech(" + JSONObject.quote(id) + "," + jsonPayload + ")";
        runWithPage(() -> web.evaluateJavascript(js, null));
    }

    private void releaseRecognizer() {
        listeningId = null;
        if (speechTimeout != null && web != null) web.removeCallbacks(speechTimeout);
        speechTimeout = null;
        if (speechRecognizer != null) speechRecognizer.destroy();
        speechRecognizer = null;
    }

    private void finishSpeech(String id, String field, String value) {
        if (!id.equals(listeningId)) return;
        releaseRecognizer();
        deliverNativeSpeech(id, "{" + JSONObject.quote(field) + ":" + JSONObject.quote(value) + "}");
    }

    private String speechError(int code) {
        switch (code) {
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                return "Permita o microfone nas permissões do Monk e do serviço de voz do Android.";
            case SpeechRecognizer.ERROR_AUDIO:
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY:
                return "O microfone está indisponível. Confira se o acesso ao microfone está ligado e tente novamente.";
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
            case SpeechRecognizer.ERROR_SERVER:
            case SpeechRecognizer.ERROR_SERVER_DISCONNECTED:
                return "O serviço de voz não respondeu. Confira a conexão e tente novamente.";
            case SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED:
            case SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE:
                return "Ative ou baixe o idioma português do Brasil no serviço de voz do Android.";
            case SpeechRecognizer.ERROR_NO_MATCH:
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                return "Não ouvi a frase. Tente falar novamente.";
            default:
                return "O serviço de voz do Android não conseguiu ouvir. Tente novamente ou digite a frase.";
        }
    }

    private void startNativeSpeech(String id) {
        if (web == null || isDestroyed()) return;
        releaseRecognizer();
        listeningId = id;
        try {
            if (SpeechRecognizer.isRecognitionAvailable(this)) {
                speechRecognizer = SpeechRecognizer.createSpeechRecognizer(this);
            } else if (SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) {
                speechRecognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(this);
            } else {
                finishSpeech(id, "error", "Ative um serviço de reconhecimento de voz no Android ou digite a frase abaixo.");
                return;
            }
            speechRecognizer.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle params) {
                    if (id.equals(listeningId)) deliverNativeSpeech(id, "{\"ready\":true}");
                }
                @Override public void onBeginningOfSpeech() {}
                @Override public void onRmsChanged(float rmsdB) {
                    long now = android.os.SystemClock.uptimeMillis();
                    if (!id.equals(listeningId) || !Float.isFinite(rmsdB) || now - lastLevelUpdate < 55) return;
                    lastLevelUpdate = now;
                    float level = Math.min(1f, Math.max(0f, (rmsdB + 2f) / 14f));
                    deliverNativeSpeech(id, "{\"level\":" + level + "}");
                }
                @Override public void onBufferReceived(byte[] buffer) {}
                @Override public void onEndOfSpeech() {
                    if (id.equals(listeningId)) deliverNativeSpeech(id, "{\"processing\":true}");
                }
                @Override public void onPartialResults(Bundle partialResults) {
                    if (!id.equals(listeningId) || partialResults == null) return;
                    ArrayList<String> partial = partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    if (partial != null && !partial.isEmpty()) {
                        String text = partial.get(0);
                        if (text != null && !text.trim().isEmpty()) {
                            deliverNativeSpeech(id, "{\"partial\":" + JSONObject.quote(text.trim()) + "}");
                        }
                    }
                }
                @Override public void onEvent(int eventType, Bundle params) {}
                @Override public void onError(int error) { finishSpeech(id, "error", speechError(error)); }
                @Override public void onResults(Bundle results) {
                    ArrayList<String> matches = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    finishSpeech(id, "text", matches != null && !matches.isEmpty() ? matches.get(0) : "");
                }
            });
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "pt-BR");
            intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
            speechTimeout = () -> finishSpeech(id, "error", "O serviço de voz não respondeu. Toque para tentar novamente.");
            web.postDelayed(speechTimeout, 35000);
            speechRecognizer.startListening(intent);
        } catch (RuntimeException e) {
            finishSpeech(id, "error", "Não foi possível iniciar o serviço de voz do Android. Confira as permissões do microfone.");
        }
    }

    static byte[] crypt(int mode, String code, String direction, byte[] iv, byte[] input) throws Exception {
        byte[] key = MessageDigest.getInstance("SHA-256").digest(code.getBytes(StandardCharsets.UTF_8));
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(mode, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, iv));
        cipher.updateAAD(("retiro/" + direction).getBytes(StandardCharsets.UTF_8));
        return cipher.doFinal(input);
    }

    private String exchange(String host, String code, String json) throws Exception {
        if (!host.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}") || !code.matches("[0-9a-f]{24}")) throw new IOException();
        InetAddress addr = InetAddress.getByName(host);
        if (!(addr.isSiteLocalAddress() || addr.isLoopbackAddress())) throw new IOException();
        HttpURLConnection conn = (HttpURLConnection) new URL("http", addr.getHostAddress(), 43821, "/v1/sync").openConnection(Proxy.NO_PROXY);
        try {
            conn.setInstanceFollowRedirects(false);
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(4000);
            conn.setReadTimeout(8000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "text/plain");
            String nonce = UUID.randomUUID().toString();
            JSONObject payload = new JSONObject(json);
            JSONObject request = new JSONObject().put("version", 3).put("nonce", nonce)
                .put("revision", payload.optString("revision", ""))
                .put("data", payload.optJSONObject("data") == null ? JSONObject.NULL : payload.getJSONObject("data"));
            byte[] iv = new byte[12];
            new SecureRandom().nextBytes(iv);
            ByteArrayOutputStream message = new ByteArrayOutputStream();
            message.write(iv);
            message.write(crypt(Cipher.ENCRYPT_MODE, code, "request", iv, request.toString().getBytes(StandardCharsets.UTF_8)));
            try (OutputStream out = conn.getOutputStream()) {
                out.write(Base64.getEncoder().encode(message.toByteArray()));
            }
            if (conn.getResponseCode() != 200) throw new IOException();
            ByteArrayOutputStream body = new ByteArrayOutputStream();
            try (InputStream in = conn.getInputStream()) {
                byte[] buffer = new byte[8192];
                int len;
                while ((len = in.read(buffer)) != -1) {
                    if (body.size() + len > 8 * 1024 * 1024) throw new IOException();
                    body.write(buffer, 0, len);
                }
            }
            byte[] raw = Base64.getDecoder().decode(body.toByteArray());
            byte[] clear = crypt(Cipher.DECRYPT_MODE, code, "response", Arrays.copyOf(raw, 12), Arrays.copyOfRange(raw, 12, raw.length));
            JSONObject response = new JSONObject(new String(clear, StandardCharsets.UTF_8));
            if (!nonce.equals(response.getString("nonce"))) throw new IOException();
            String key = response.optString("voiceKey", "");
            if (!key.isEmpty() && !key.equals(voiceKey())) {
                try (FileOutputStream output = openFileOutput("gemini-galaxy", MODE_PRIVATE)) {
                    output.write(key.getBytes(StandardCharsets.UTF_8));
                }
            }
            return new JSONObject().put("data", response.get("data"))
                    .put("revision", response.optString("revision", "")).toString();
        } finally {
            conn.disconnect();
        }
    }

    private boolean isSystemDark() {
        int mode = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return mode == Configuration.UI_MODE_NIGHT_YES;
    }

    private void applyAppearance(boolean dark, int color) {
        // The app surface extends under the status bar and gesture indicator.
        pageBackground.setColor(color);
        if (web != null) web.setBackgroundColor(color);
        darkPage = dark;
        updateBarIcons();
    }

    private void updateBarIcons() {
        int status = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS;
        int navigation = WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
        boolean darkNavigation = navigationButtons.equals(Insets.NONE) ? darkPage : isSystemDark();
        int appearance = (darkPage ? 0 : status) | (darkNavigation ? 0 : navigation);
        WindowInsetsController controller = getWindow().getInsetsController();
        if (controller != null) controller.setSystemBarsAppearance(appearance, status | navigation);
    }

    private static String readText(InputStream input, int limit) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        byte[] buf = new byte[4096];
        int n;
        while ((n = input.read(buf)) != -1) {
            if (bytes.size() + n > limit) throw new IOException();
            bytes.write(buf, 0, n);
        }
        return bytes.toString("UTF-8");
    }

    private String voiceKey() {
        try (FileInputStream input = openFileInput("gemini-galaxy")) {
            return readText(input, 1024).trim();
        } catch (IOException e) {
            return "";
        }
    }

    private JSONObject callGemini(String payload) throws Exception {
        String key = voiceKey();
        if (key.isEmpty()) return new JSONObject().put("error", "Sincronize com o Mac para habilitar a voz.");
        if (payload.length() > 1800000) return new JSONObject().put("error", "A gravação ultrapassou o limite.");
        URL endpoint = new URL("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent");
        HttpURLConnection connection = (HttpURLConnection) endpoint.openConnection();
        try {
            connection.setInstanceFollowRedirects(false);
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(6000);
            connection.setReadTimeout(30000);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setRequestProperty("x-goog-api-key", key);
            try (OutputStream out = connection.getOutputStream()) {
                out.write(payload.getBytes(StandardCharsets.UTF_8));
            }
            int status = connection.getResponseCode();
            JSONObject response = new JSONObject().put("status", status);
            if (status == 200) try (InputStream input = connection.getInputStream()) {
                response.put("body", new JSONObject(readText(input, 65536)));
            }
            return response;
        } finally {
            connection.disconnect();
        }
    }

    private void runWidgetTask(Runnable task) {
        if (widgetWorker.isShutdown()) return;
        try {
            widgetWorker.execute(task);
        } catch (RejectedExecutionException ignored) { }
    }

    private File stagedBackup() { return new File(getCacheDir(), "monk-export.json"); }

    private void deliverBackup() {
        if (backupEvent == null || !pageReady || isDestroyed()) return;
        // Avoid quoting and compiling a multi-megabyte JSON file as JavaScript.
        if ("import".equals(backupEvent)) selectedDiary = backupValue;
        web.evaluateJavascript("window.monkBackupResult(" + JSONObject.quote(backupEvent) + ")", null);
        backupEvent = null;
        backupValue = null;
    }

    private void backupResult(String event, String value) {
        runWithPage(() -> {
            backupEvent = event;
            backupValue = value;
            deliverBackup();
        });
    }

    private void pickDiary(boolean exporting) {
        runWithPage(() -> {
            Intent intent = new Intent(exporting ? Intent.ACTION_CREATE_DOCUMENT : Intent.ACTION_OPEN_DOCUMENT);
            intent.setType(exporting ? "application/json" : "*/*");
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            if (exporting) intent.putExtra(Intent.EXTRA_TITLE, "diario-monk-" + java.time.LocalDate.now() + ".json");
            try { startActivityForResult(intent, exporting ? EXPORT_DIARY : IMPORT_DIARY); }
            catch (android.content.ActivityNotFoundException e) { backupResult(exporting ? "exportError" : "error", ""); }
        });
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent result) {
        super.onActivityResult(requestCode, resultCode, result);
        if (requestCode != EXPORT_DIARY && requestCode != IMPORT_DIARY) return;
        if (resultCode != RESULT_OK || result == null || result.getData() == null) {
            if (requestCode == EXPORT_DIARY) stagedBackup().delete();
            return;
        }
        android.net.Uri uri = result.getData();
        String failure = requestCode == EXPORT_DIARY ? "exportError" : "error";
        if (!"content".equals(uri.getScheme())) { backupResult(failure, ""); return; }
        worker.execute(() -> {
            try {
                if (requestCode == EXPORT_DIARY) {
                    try (InputStream in = new FileInputStream(stagedBackup());
                         OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                        if (out == null) throw new IOException();
                        byte[] buf = new byte[8192];
                        int count;
                        while ((count = in.read(buf)) != -1) out.write(buf, 0, count);
                    }
                    backupResult("saved", "");
                } else {
                    try (InputStream in = getContentResolver().openInputStream(uri)) {
                        if (in == null) throw new IOException();
                        backupResult("import", DiaryFiles.read(in, DiaryFiles.MAX_IMPORT));
                    }
                }
            } catch (DiaryFiles.TooLarge e) {
                backupResult("tooLarge", "");
            } catch (IOException | RuntimeException e) { backupResult(failure, ""); }
            finally { if (requestCode == EXPORT_DIARY) stagedBackup().delete(); }
        });
    }

    private void reminderPermission(boolean granted) {
        boolean allowed = granted && ReminderReceiver.allowed(this);
        web.evaluateJavascript("window.MonkReminders.permission(" + allowed + ")", null);
    }

    private class Bridge {
        @JavascriptInterface public void updateApp(String action) {
            runWithPage(() -> updates.action(action));
        }
        @JavascriptInterface public boolean playBuild() { return !BuildConfig.DEBUG; }
        @JavascriptInterface public String appVersion() { return BuildConfig.VERSION_NAME; }
        @JavascriptInterface public String reminderMetrics(String id) { return ReminderReceiver.metrics(MainActivity.this,id); }
        @JavascriptInterface public void requestReminders() {
            runWithPage(() -> {
                if (android.os.Build.VERSION.SDK_INT >= 33 &&
                        checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 103);
                else reminderPermission(true);
            });
        }
        @JavascriptInterface public String takeSelectedDiary() {
            String text = selectedDiary;
            selectedDiary = null;
            return text;
        }
        @JavascriptInterface public String packDiary(String json) { return DiaryFiles.pack(json); }
        @JavascriptInterface public String unpackDiary(String encoded) { return DiaryFiles.unpack(encoded); }
        @JavascriptInterface public void importDiary() { pickDiary(false); }
        @JavascriptInterface public void exportDiary(String raw) {
            try (FileOutputStream out = new FileOutputStream(stagedBackup())) {
                out.write(raw.getBytes(StandardCharsets.UTF_8));
            } catch (IOException e) { backupResult("exportError", ""); return; }
            pickDiary(true);
        }
        @JavascriptInterface public String readDiarySnapshot() {
            return DiarySnapshot.read(MainActivity.this);
        }
        @JavascriptInterface public boolean saveDiarySnapshot(String json) {
            return DiarySnapshot.save(MainActivity.this, json);
        }
        @JavascriptInterface public String readDiaryChanges() {
            return DiarySnapshot.readChanges(MainActivity.this);
        }
        @JavascriptInterface public boolean saveDiaryChanges(String json) {
            return DiarySnapshot.saveChanges(MainActivity.this, json);
        }
        @JavascriptInterface public boolean isolateDiarySnapshot() {
            return DiarySnapshot.isolate(MainActivity.this);
        }
        @JavascriptInterface public String widgetTaps() { return WidgetStore.pending(MainActivity.this); }
        @JavascriptInterface public boolean isolateWidgetData() { return WidgetStore.isolateWidgetData(MainActivity.this); }
        @JavascriptInterface public String widgetRecovery() { return WidgetStore.recovery(MainActivity.this); }
        @JavascriptInterface public void confirmWidgetRecovery(String observed) {
            WidgetStore.confirmRecovery(MainActivity.this, observed);
        }
        @JavascriptInterface public void widgetSnapshots(String diary, String water, String rings, String accepted, String records) {
            android.content.Context app = getApplicationContext();
            runWidgetTask(() -> WidgetStore.publish(app, diary, water, rings, accepted, records));
        }
        @JavascriptInterface public boolean canPinWidget() {
            AppWidgetManager awm = getSystemService(AppWidgetManager.class);
            return awm != null && awm.isRequestPinAppWidgetSupported();
        }
        @JavascriptInterface public void pinWidget(String kind) {
            runWithPage(() -> {
                AppWidgetManager awm = getSystemService(AppWidgetManager.class);
                if (awm == null || !awm.isRequestPinAppWidgetSupported()) return;
                Class<?> target = "water".equals(kind) ? WaterWidget.class
                        : "quick".equals(kind) ? QuickHabitWidget.class
                        : "rings".equals(kind) ? HabitRingsWidget.class
                        : "diary".equals(kind) ? DiaryWidget.class : VoiceWidget.class;
                awm.requestPinAppWidget(new ComponentName(MainActivity.this, target), null, null);
            });
        }
        @JavascriptInterface public void widgetTheme(String style, String mode, boolean dark, String surface, String accent, String ink) {
            android.content.Context app = getApplicationContext();
            runWidgetTask(() -> {
                if (!WidgetTheme.save(app, style, mode, dark, surface, accent, ink)) return;
                WaterWidget.refresh(app);
                QuickHabitWidget.refresh(app);
                HabitRingsWidget.refresh(app);
                DiaryWidget.refresh(app);
                VoiceWidget.refresh(app);
            });
        }
        @JavascriptInterface public boolean canPlayFeedback() {
            AudioManager audio = getSystemService(AudioManager.class);
            NotificationManager notifications = getSystemService(NotificationManager.class);
            return audio != null && notifications != null
                    && audio.getRingerMode() == AudioManager.RINGER_MODE_NORMAL
                    && audio.getStreamVolume(AudioManager.STREAM_MUSIC) > 0
                    && notifications.getCurrentInterruptionFilter() == NotificationManager.INTERRUPTION_FILTER_ALL;
        }
        @JavascriptInterface public void haptic() {
            runWithPage(() -> {
                if (web.hasWindowFocus()) {
                    web.performHapticFeedback(HapticFeedbackConstants.CONFIRM);
                }
            });
        }
        @JavascriptInterface public void speakReply(String id, String text) {
            if (id == null || id.length() > 64 || text == null || text.isEmpty() || text.length() > 500) return;
            runWithPage(() -> {
                if (!resumed || !canPlayFeedback()) return;
                if (spokenReply == null) spokenReply = new SpokenReply(MainActivity.this,
                    failedId -> {
                        if (web != null) web.evaluateJavascript("window.voiceReplyUnavailable(" + JSONObject.quote(failedId) + ")", null);
                    },
                    (utteranceId, state) -> {
                        if (web != null) web.evaluateJavascript("window.voiceReplyState?.(" + JSONObject.quote(utteranceId) + "," + JSONObject.quote(state) + ")", null);
                    });
                spokenReply.speak(id, text);
            });
        }
        @JavascriptInterface public void stopReply() {
            runWithPage(() -> { if (spokenReply != null) spokenReply.stop(); });
        }
        @JavascriptInterface public boolean voiceReady() { return !voiceKey().isEmpty(); }
        @JavascriptInterface public void nativeSpeech(String id) {
            runWithPage(() -> {
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    startNativeSpeech(id);
                } else {
                    pendingNativeSpeechId = id;
                    if (!requestingSpeechPermission) {
                        requestingSpeechPermission = true;
                        requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 102);
                    }
                }
            });
        }
        @JavascriptInterface public void cancelNativeSpeech(String id) {
            runWithPage(() -> {
                if (id.equals(pendingNativeSpeechId)) pendingNativeSpeechId = null;
                if (id.equals(listeningId)) releaseRecognizer();
            });
        }
        @JavascriptInterface public void finishQuick() { runWithPage(() -> moveTaskToBack(true)); }
        @JavascriptInterface public void voice(String id, String payload) {
            voiceWorker.execute(() -> {
                String result;
                try { result = callGemini(payload).toString(); }
                catch (Exception e) { result = "{\"error\":\"Confira a conexão com a internet e tente novamente.\"}"; }
                final String js = "window.finishAndroidVoice(" + JSONObject.quote(id) + "," + result + ")";
                runWithPage(() -> web.evaluateJavascript(js, null));
            });
        }
        @JavascriptInterface public boolean systemDark() { return isSystemDark(); }
        @JavascriptInterface public void appearance(boolean dark, String background) {
            if (background == null || !background.matches("#[0-9a-fA-F]{6}")) return;
            runWithPage(() -> applyAppearance(dark, Color.parseColor(background)));
        }
        @JavascriptInterface public void sync(String host, String code, String data) {
            worker.execute(() -> {
                String result;
                try { result = JSONObject.quote(exchange(host, code, data)); }
                catch (Exception e) { result = "null"; }
                final String js = "window.finishAndroidSync(" + result + ")";
                runWithPage(() -> web.evaluateJavascript(js, null));
            });
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (web == null) {
            super.onBackPressed();
            return;
        }
        web.evaluateJavascript("window.dismissRetiro ? window.dismissRetiro() : false", handled -> {
            if (web != null && !"true".equals(handled)) super.onBackPressed();
        });
    }

    private static boolean isEmulator() {
        String fp = Build.FINGERPRINT != null ? Build.FINGERPRINT.toLowerCase(Locale.ROOT) : "";
        String hw = Build.HARDWARE != null ? Build.HARDWARE.toLowerCase(Locale.ROOT) : "";
        String prod = Build.PRODUCT != null ? Build.PRODUCT.toLowerCase(Locale.ROOT) : "";
        return fp.contains("generic") || fp.contains("emulator")
            || hw.contains("ranchu") || hw.contains("goldfish")
            || prod.contains("sdk_gphone") || prod.contains("emulator");
    }

    @Override
    protected void onDestroy() {
        worker.shutdownNow();
        voiceWorker.shutdownNow();
        widgetWorker.shutdown();
        releasePage();
        super.onDestroy();
    }
}
