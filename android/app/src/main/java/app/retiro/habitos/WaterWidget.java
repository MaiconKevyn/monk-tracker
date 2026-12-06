package app.retiro.habitos;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.ColorStateList;
import android.widget.RemoteViews;
import java.text.NumberFormat;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public class WaterWidget extends AppWidgetProvider {
    private static final String ADD = "app.retiro.habitos.ADD_WATER";

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("water-widget", 0);
    }

    static synchronized String pending(Context c) {
        return prefs(c).getString("pending", "[]");
    }

    static synchronized void publish(Context c, String snapshot, String imported) {
        SharedPreferences p = prefs(c);
        if (snapshot.equals(p.getString("snapshot", "{}")) && "[]".equals(imported)) return;
        try {
            Set<String> known = new HashSet<>();
            JSONArray accepted = new JSONArray(imported);
            for (int i = 0; i < accepted.length(); i++) known.add(accepted.getString(i));
            JSONArray taps = new JSONArray(pending(c)), remaining = new JSONArray();
            for (int i = 0; i < taps.length(); i++) {
                JSONObject tap = taps.getJSONObject(i);
                if (!known.contains(tap.getString("key"))) remaining.put(tap);
            }
            if (p.edit().putString("snapshot", snapshot).putString("pending", remaining.toString()).commit()) refresh(c);
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    private static double current(JSONObject cfg, JSONArray taps, String day) throws JSONException {
        double total = day.equals(cfg.optString("date")) ? cfg.optDouble("total", 0) : 0;
        for (int i = 0; i < taps.length(); i++) {
            JSONObject tap = taps.getJSONObject(i);
            if (day.equals(tap.getString("day")) && cfg.getString("id").equals(tap.getString("id"))
                    && cfg.getString("unit").equals(tap.getString("unit"))) total += tap.getDouble("amount");
        }
        return Math.round(total * 1000) / 1000.0;
    }

    private static synchronized void add(Context c, String expectedId) {
        try {
            JSONObject cfg = WidgetSchedule.forToday(prefs(c).getString("snapshot", "{}"));
            if (!cfg.has("id") || !cfg.getString("id").equals(expectedId)) { refresh(c); return; }
            String day = LocalDate.now().toString();
            JSONArray taps = new JSONArray(pending(c));
            if (current(cfg, taps, day) + cfg.getDouble("amount") > 1000000) return;
            taps.put(new JSONObject().put("key", "voice/" + UUID.randomUUID() + "/" + day).put("day", day)
                    .put("id", cfg.getString("id")).put("amount", cfg.getDouble("amount")).put("unit", cfg.getString("unit")));
            if (prefs(c).edit().putString("pending", taps.toString()).commit()) refresh(c);
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        if (ADD.equals(intent.getAction())) add(c, intent.getStringExtra("id"));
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
            JSONObject cfg = WidgetSchedule.forToday(prefs(c).getString("snapshot", "{}"));
            PendingIntent tap;
            if (cfg.has("id")) {
                double total = current(cfg, new JSONArray(pending(c)), LocalDate.now().toString());
                double goal = cfg.getDouble("goal");
                int pct = goal > 0 ? Math.min(100, (int) Math.round(100.0 * total / goal)) : 0;
                NumberFormat fmt = NumberFormat.getInstance(Locale.forLanguageTag("pt-BR"));
                String progress = (total >= goal ? "✓ " : "") + fmt.format(total) + " / " + fmt.format(goal) + " " + cfg.getString("unit");
                views.setTextViewText(R.id.water_title, cfg.getString("name") + " · +" + fmt.format(cfg.getDouble("doseMl")) + " ml");
                views.setTextViewText(R.id.water_progress, progress);
                views.setProgressBar(R.id.water_bar, 100, pct, false);
                tap = PendingIntent.getBroadcast(c, 0, new Intent(c, WaterWidget.class).setAction(ADD).putExtra("id", cfg.getString("id")), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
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
