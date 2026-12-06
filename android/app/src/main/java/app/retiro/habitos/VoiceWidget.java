package app.retiro.habitos;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;
import java.util.UUID;

public class VoiceWidget extends AppWidgetProvider {
    static boolean isVoiceIntent(Context ctx, Intent intent) {
        String saved = ctx.getSharedPreferences("widget", 0).getString("ticket", null);
        return saved != null && intent != null && saved.equals(intent.getStringExtra("ticket"));
    }

    static synchronized PendingIntent createVoicePendingIntent(Context ctx, int requestCode) {
        SharedPreferences prefs = ctx.getSharedPreferences("widget", 0);
        String ticket = prefs.getString("ticket", null);
        if (ticket == null) {
            ticket = UUID.randomUUID().toString();
            prefs.edit().putString("ticket", ticket).apply();
        }
        Intent start = new Intent(ctx, MainActivity.class).putExtra("ticket", ticket);
        return PendingIntent.getActivity(ctx, requestCode, start, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static synchronized void refresh(Context ctx) {
        AppWidgetManager manager = AppWidgetManager.getInstance(ctx);
        ComponentName component = new ComponentName(ctx, VoiceWidget.class);
        if (manager.getAppWidgetIds(component).length == 0) return;
        RemoteViews views = new RemoteViews(ctx.getPackageName(), R.layout.voice_widget);
        WidgetTheme theme = WidgetTheme.current(ctx);
        WidgetTheme.tintBg(views, R.id.voice_widget, theme.bg);
        WidgetTheme.tintBg(views, R.id.voice_badge, theme.accent);
        WidgetTheme.tintIcon(views, R.id.voice_icon, theme.onAccent);
        views.setTextColor(R.id.voice_title, theme.ink);
        views.setTextColor(R.id.voice_subtitle, theme.muted);
        views.setOnClickPendingIntent(R.id.voice_widget, createVoicePendingIntent(ctx, 1));
        manager.updateAppWidget(component, views);
    }

    @Override
    public void onUpdate(Context ctx, AppWidgetManager manager, int[] ids) {
        refresh(ctx);
    }
}
