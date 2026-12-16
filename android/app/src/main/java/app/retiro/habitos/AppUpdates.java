package app.retiro.habitos;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.Executor;
import java.util.function.BiConsumer;
import org.json.JSONObject;

final class AppUpdates {
    private final Activity activity;
    private final Executor worker;
    private final BiConsumer<String,String> report;
    private final PlayUpdates play;
    private static final String RELEASES = "https://github.com/MaiconKevyn/monk-tracker/releases/latest";

    AppUpdates(Activity activity, Executor worker, BiConsumer<String,String> report) {
        this.activity = activity;
        this.worker = worker;
        this.report = report;
        // The GitHub APK has a different signing key. Never offer it to Play users.
        play = BuildConfig.DEBUG ? null : new PlayUpdates(activity, AppUpdateManagerFactory.create(activity), report);
    }

    void close() {
        if (play != null) play.close();
    }

    void action(String action) {
        switch (action) {
            case "check":
                if (play != null) play.check(false);
                else worker.execute(this::checkRelease);
                break;
            case "start":
                if (play != null) play.check(true);
                else open(RELEASES);
                break;
            case "install":
                if (play != null) play.install();
                break;
            case "store":
                open(play == null ? RELEASES : "https://play.google.com/store/apps/details?id=" + activity.getPackageName());
                break;
        }
    }

    private void open(String url) {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        if (play != null) intent.setPackage("com.android.vending");
        try { activity.startActivity(intent); }
        catch (RuntimeException unavailable) {
            try { activity.startActivity(intent.setPackage(null)); }
            catch (RuntimeException failed) { report.accept("error", ""); }
        }
    }

    private void checkRelease() {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL("https://api.github.com/repos/MaiconKevyn/monk-tracker/releases/latest").openConnection();
            conn.setConnectTimeout(5000);
            conn.setReadTimeout(5000);
            conn.setInstanceFollowRedirects(false);
            conn.setRequestProperty("User-Agent", "Monk-Habit-Tracker");
            try (java.io.InputStream in = conn.getInputStream()) {
                java.io.ByteArrayOutputStream body = new java.io.ByteArrayOutputStream();
                byte[] buffer = new byte[4096];
                int count;
                while ((count = in.read(buffer)) != -1) {
                    if (body.size() + count > 512 * 1024) throw new java.io.IOException();
                    body.write(buffer, 0, count);
                }
                JSONObject release = new JSONObject(body.toString("UTF-8"));
                report.accept("release", release.getString("tag_name"));
            }
        } catch (Exception e) { report.accept("error", ""); }
        finally { if (conn != null) conn.disconnect(); }
    }
}
