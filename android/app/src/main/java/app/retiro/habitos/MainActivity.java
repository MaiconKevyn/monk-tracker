package app.retiro.habitos;

import android.app.Activity;
import android.app.NotificationManager;
import android.media.AudioManager;
import android.view.HapticFeedbackConstants;
import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.graphics.Color;
import android.webkit.*;
import android.content.res.Configuration;
import android.view.WindowInsetsController;
import android.view.WindowInsets;
import android.widget.FrameLayout;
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
    private PermissionRequest microphoneRequest;
    private boolean pageReady, quickRequested;
    private WebView web;
    private FrameLayout frame;
    private static final String ORIGIN = "https://appassets.androidplatform.net/";
    private static final Map<String,String> ASSETS = Map.ofEntries(
        Map.entry("index.html", "text/html"),
        Map.entry("style.css", "text/css"),
        Map.entry("themes.css", "text/css"),
        Map.entry("system.css", "text/css"),
        Map.entry("feedback.css", "text/css"),
        Map.entry("feedback.js", "application/javascript"),
        Map.entry("assets/feedback/pixel.wav", "audio/wav"),
        Map.entry("assets/feedback/orbit.wav", "audio/wav"),
        Map.entry("assets/feedback/brisa.wav", "audio/wav"),
        Map.entry("app.js", "application/javascript"),
        Map.entry("model.js", "application/javascript"),
        Map.entry("icons.js", "application/javascript"),
        Map.entry("voice-model.js", "application/javascript"),
        Map.entry("voice.js", "application/javascript"),
        Map.entry("theme.js", "application/javascript"),
        Map.entry("assets/monkey.png", "image/png"),
        Map.entry("assets/sanctuary.png", "image/png"),
        Map.entry("assets/brisa.jpg", "image/jpeg"),
        Map.entry("assets/workbench.ttf", "font/ttf"),
        Map.entry("assets/instrument-serif.ttf", "font/ttf")
    );

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        quickRequested = VoiceWidget.isVoiceIntent(this,getIntent());
        frame = new FrameLayout(this);
        web = new WebView(this);
        frame.addView(web);
        setContentView(frame);
        getWindow().setNavigationBarContrastEnforced(false);
        boolean dark = isSystemDark();
        applyAppearance(dark, dark ? "#191b2c" : "#f6f1e4");
        frame.setOnApplyWindowInsetsListener((view,insets) -> {
            android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            view.setPadding(bars.left,bars.top,bars.right,bars.bottom);
            return insets;
        });
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.addJavascriptInterface(new Bridge(),"AndroidRetiro");
        web.setWebChromeClient(new WebChromeClient(){
            @Override public void onPermissionRequest(PermissionRequest request){
                if(!"https://appassets.androidplatform.net".equals(request.getOrigin().toString().replaceAll("/$","")) ||
                    !Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)){
                    request.deny(); return;
                }
                if(checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED){
                    request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE}); return;
                }
                if(microphoneRequest!=null) microphoneRequest.deny();
                microphoneRequest=request;
                requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO},101);
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request){
                if(microphoneRequest==request) microphoneRequest=null;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView v,String url){
                pageReady= (ORIGIN+"index.html").equals(url);
                launchQuick();
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                String url = r.getUrl().toString();
                if (url.startsWith(ORIGIN)) {
                    String file = url.substring(ORIGIN.length());
                    if (ASSETS.containsKey(file)) try {
                        return new WebResourceResponse(ASSETS.get(file),"UTF-8",getAssets().open(file));
                    } catch (IOException ignored) { }
                }
                return new WebResourceResponse("text/plain","UTF-8",404,"Missing",Collections.emptyMap(),null);
            }
        });
        web.loadUrl(ORIGIN+"index.html");
    }

    @Override public void onRequestPermissionsResult(int code,String[] perms,int[] grants){
        super.onRequestPermissionsResult(code,perms,grants);
        if(code!=101 || microphoneRequest==null) return;
        if(grants.length>0 && grants[0]==PackageManager.PERMISSION_GRANTED)
            microphoneRequest.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
        else microphoneRequest.deny();
        microphoneRequest=null;
    }
    @Override protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);
        quickRequested=VoiceWidget.isVoiceIntent(this,intent);
        launchQuick();
    }
    private void launchQuick(){
        if(pageReady && quickRequested){
            quickRequested=false;
            web.evaluateJavascript("openVoice(true)",null);
        }
    }
    static byte[] crypt(int mode, String code, String direction, byte[] iv, byte[] input) throws Exception {
        byte[] key = MessageDigest.getInstance("SHA-256").digest(code.getBytes(StandardCharsets.UTF_8));
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(mode,new SecretKeySpec(key,"AES"),new GCMParameterSpec(128,iv));
        cipher.updateAAD(("retiro/"+direction).getBytes(StandardCharsets.UTF_8));
        return cipher.doFinal(input);
    }

    private String exchange(String host,String code,String json) throws Exception {
        if (!host.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}") || !code.matches("[0-9a-f]{24}")) throw new IOException();
        InetAddress addr = InetAddress.getByName(host);
        if (!(addr.isSiteLocalAddress() || addr.isLoopbackAddress())) throw new IOException();
        HttpURLConnection conn = (HttpURLConnection)new URL("http",addr.getHostAddress(),43821,"/v1/sync").openConnection(Proxy.NO_PROXY);
        try {
            conn.setInstanceFollowRedirects(false);
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(4000);
            conn.setReadTimeout(8000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type","text/plain");
            String nonce = UUID.randomUUID().toString();
            JSONObject request = new JSONObject().put("version",2).put("nonce",nonce).put("data",new JSONObject(json));
            byte[] iv = new byte[12];
            new SecureRandom().nextBytes(iv);
            ByteArrayOutputStream message = new ByteArrayOutputStream();
            message.write(iv);
            message.write(crypt(Cipher.ENCRYPT_MODE,code,"request",iv,request.toString().getBytes(StandardCharsets.UTF_8)));
            try (OutputStream out = conn.getOutputStream()) { out.write(Base64.getEncoder().encode(message.toByteArray())); }
            if (conn.getResponseCode() != 200) throw new IOException();
            ByteArrayOutputStream body = new ByteArrayOutputStream();
            try (InputStream in = conn.getInputStream()) {
                byte[] buffer = new byte[8192];
                int len;
                while ((len = in.read(buffer)) != -1) {
                    if (body.size()+len > 8*1024*1024) throw new IOException();
                    body.write(buffer,0,len);
                }
            }
            byte[] raw = Base64.getDecoder().decode(body.toByteArray());
            byte[] clear = crypt(Cipher.DECRYPT_MODE,code,"response", Arrays.copyOf(raw,12), Arrays.copyOfRange(raw,12,raw.length));
            JSONObject response = new JSONObject(new String(clear,StandardCharsets.UTF_8));
            if (!nonce.equals(response.getString("nonce"))) throw new IOException();
            String key=response.optString("voiceKey","");
            if(!key.isEmpty() && !key.equals(voiceKey())) {
                try(FileOutputStream output=openFileOutput("gemini-galaxy",MODE_PRIVATE)){
                    output.write(key.getBytes(StandardCharsets.UTF_8));
                }
            }
            return response.getJSONObject("data").toString();
        } finally { conn.disconnect(); }
    }

    private boolean isSystemDark() {
        int mode = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return mode == Configuration.UI_MODE_NIGHT_YES;
    }

    private void applyAppearance(boolean dark, String background) {
        int color = Color.parseColor(background);
        frame.setBackgroundColor(color);
        web.setBackgroundColor(color);
        int bars = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
        getWindow().getInsetsController().setSystemBarsAppearance(dark ? 0 : bars, bars);
    }

    private static String readText(InputStream input,int limit) throws IOException {
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        byte[] buf=new byte[4096];
        int n;
        while((n=input.read(buf))!=-1){
            if(bytes.size()+n>limit) throw new IOException();
            bytes.write(buf,0,n);
        }
        return bytes.toString("UTF-8");
    }
    private String voiceKey(){
        try(FileInputStream input=openFileInput("gemini-galaxy")){
            return readText(input,1024).trim();
        } catch(IOException e){return "";}
    }
    private JSONObject callGemini(String payload) throws Exception{
        String key=voiceKey();
        if(key.isEmpty()) return new JSONObject().put("error","Sincronize com o Mac para habilitar a voz.");
        if(payload.length()>1800000) return new JSONObject().put("error","A gravação ultrapassou o limite.");
        URL endpoint=new URL("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent");
        HttpURLConnection connection=(HttpURLConnection)endpoint.openConnection();
        try{
            connection.setInstanceFollowRedirects(false);
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(6000);
            connection.setReadTimeout(30000);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type","application/json");
            connection.setRequestProperty("x-goog-api-key",key);
            try(OutputStream out=connection.getOutputStream()){out.write(payload.getBytes(StandardCharsets.UTF_8));}
            int status=connection.getResponseCode();
            JSONObject response=new JSONObject().put("status",status);
            if(status==200) try(InputStream input=connection.getInputStream()){
                response.put("body",new JSONObject(readText(input,65536)));
            }
            return response;
        } finally{connection.disconnect();}
    }
    private class Bridge {
        @JavascriptInterface public String waterTaps(){return WaterWidget.pending(MainActivity.this);}
        @JavascriptInterface public void waterSnapshot(String snapshot,String accepted){
            WaterWidget.publish(MainActivity.this,snapshot,accepted);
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
            runOnUiThread(() -> {
                if (!isDestroyed() && web.hasWindowFocus()) {
                    // The view API honors the system touch-feedback setting.
                    web.performHapticFeedback(HapticFeedbackConstants.CONFIRM);
                }
            });
        }
        @JavascriptInterface public boolean voiceReady(){return !voiceKey().isEmpty();}
        @JavascriptInterface public void finishQuick(){runOnUiThread(()->moveTaskToBack(true));}
        @JavascriptInterface public void voice(String id,String payload){
            voiceWorker.execute(()->{
                String result;
                try{result=callGemini(payload).toString();}
                catch(Exception e){result="{\"error\":\"Confira a conexão com a internet e tente novamente.\"}";}
                final String js="window.finishAndroidVoice("+JSONObject.quote(id)+","+result+")";
                runOnUiThread(()->{if(!isDestroyed()) web.evaluateJavascript(js,null);});
            });
        }
        @JavascriptInterface public boolean systemDark() { return isSystemDark(); }
        @JavascriptInterface public void appearance(boolean dark, String background) {
            if (background == null || !background.matches("#[0-9a-fA-F]{6}")) return;
            runOnUiThread(() -> { if (!isDestroyed()) applyAppearance(dark, background); });
        }
        @JavascriptInterface public void sync(String host,String code,String data) {
            worker.execute(()->{
                String result;
                try { result = JSONObject.quote(exchange(host,code,data)); }
                catch (Exception e) { result = "null"; }
                final String js = "window.finishAndroidSync("+result+")";
                runOnUiThread(()->{ if (!isDestroyed()) web.evaluateJavascript(js,null); });
            });
        }
    }
    @Override public void onBackPressed() {
        web.evaluateJavascript("window.dismissRetiro ? window.dismissRetiro() : false",handled->{
            if (!"true".equals(handled)) super.onBackPressed();
        });
    }
    @Override protected void onDestroy() {
        worker.shutdownNow();
        voiceWorker.shutdownNow();
        web.removeJavascriptInterface("AndroidRetiro");
        web.destroy();
        super.onDestroy();
    }
}
