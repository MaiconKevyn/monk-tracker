package app.retiro.habitos;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.widget.RemoteViews;
import java.text.NumberFormat;
import java.time.LocalDate;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public class WaterWidget extends AppWidgetProvider {
    private static final String ADD = "app.retiro.habitos.ADD_WATER";

    @Override
    public void onReceive(Context c, Intent intent) {
        if (ADD.equals(intent.getAction())) WidgetStore.tap(c, "water", -1, intent.getStringExtra("id"));
        else super.onReceive(c, intent);
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager manager, int[] ids) {
        refresh(c);
    }

    static synchronized void refresh(Context c) {
        AppWidgetManager manager = AppWidgetManager.getInstance(c);
        ComponentName component = new ComponentName(c, WaterWidget.class);
        if (manager.getAppWidgetIds(component).length == 0) return;
        RemoteViews views = new RemoteViews(c.getPackageName(), R.layout.water_widget);
        WidgetTheme theme = WidgetTheme.current(c);
        WidgetTheme.tintBg(views, R.id.water_button, theme.bg);
        WidgetTheme.tintIcon(views, R.id.water_icon, theme.accent);
        views.setTextColor(R.id.water_title, theme.ink);
        views.setTextColor(R.id.water_progress, theme.muted);
        views.setColorStateList(R.id.water_bar, "setProgressTintList", ColorStateList.valueOf(theme.accent));
        views.setColorStateList(R.id.water_bar, "setProgressBackgroundTintList", ColorStateList.valueOf(theme.track));
        try {
            JSONObject cfg = WidgetStore.today(c, "water");
            PendingIntent tap;
            if (cfg.has("id")) {
                String day = LocalDate.now().toString();
                double total = WidgetStore.total(cfg, new JSONArray(WidgetStore.pending(c)), day, day.equals(cfg.optString("date")));
                double goal = cfg.getDouble("goal");
                int pct = goal > 0 ? Math.min(100, (int) Math.round(100.0 * total / goal)) : 0;
                NumberFormat fmt = NumberFormat.getInstance(Locale.forLanguageTag("pt-BR"));
                String progress = (total >= goal ? "✓ " : "") + fmt.format(total) + " / " + fmt.format(goal) + " " + cfg.getString("unit");
                views.setTextViewText(R.id.water_title, cfg.getString("name") + " · +" + fmt.format(cfg.getDouble("doseMl")) + " ml");
                views.setTextViewText(R.id.water_progress, progress);
                views.setProgressBar(R.id.water_bar, 100, pct, false);
                tap = PendingIntent.getBroadcast(c, 0, new Intent(c, WaterWidget.class).setAction(ADD).setData(android.net.Uri.fromParts("monk", cfg.getString("id"), null)).putExtra("id", cfg.getString("id")), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            } else {
                views.setTextViewText(R.id.water_title, c.getString(R.string.water_name));
                views.setTextViewText(R.id.water_progress, c.getString(R.string.water_setup));
                views.setProgressBar(R.id.water_bar, 100, 0, false);
                tap = PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
            }
            views.setOnClickPendingIntent(R.id.water_button, tap);
            manager.updateAppWidget(component, views);
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }
}
