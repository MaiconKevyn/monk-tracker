package app.retiro.habitos;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.util.SizeF;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import java.text.NumberFormat;
import java.time.LocalDate;
import java.util.Locale;
import java.util.Map;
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
        try {
            JSONObject cfg = WidgetStore.today(c, "water");
            RemoteViews compact = compactView(c, cfg);
            RemoteViews tall = expandedView(compact, cfg.has("id"));
            manager.updateAppWidget(component, new RemoteViews(Map.of(
                    new SizeF(100, 48), compact, new SizeF(118, 96), tall)));
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    // Launchers with no size information fall back to this view.
    static RemoteViews compactView(Context c, JSONObject cfg) throws JSONException {
        RemoteViews views = new RemoteViews(c.getPackageName(), R.layout.water_widget);
        WidgetTheme theme = WidgetTheme.current(c);
        WidgetTheme.tintBg(views, R.id.water_button, theme.bg);
        WidgetTheme.tintIcon(views, R.id.water_icon, theme.accent);
        views.setTextColor(R.id.water_name, theme.muted);
        views.setTextColor(R.id.water_title, theme.ink);
        views.setTextColor(R.id.water_progress, theme.muted);
        views.setColorStateList(R.id.water_bar, "setProgressTintList", ColorStateList.valueOf(theme.progressTint()));
        views.setColorStateList(R.id.water_bar, "setProgressBackgroundTintList", ColorStateList.valueOf(theme.track));
        // Always reset the optional label when the launcher reuses an expanded view.
        views.setViewVisibility(R.id.water_name, View.GONE);
        views.setViewLayoutHeight(R.id.water_action, 20, TypedValue.COMPLEX_UNIT_DIP);
        views.setViewLayoutHeight(R.id.water_progress, 16, TypedValue.COMPLEX_UNIT_DIP);
        PendingIntent tap;
        if (cfg.has("id")) {
            String day = LocalDate.now().toString();
            double total = WidgetStore.total(cfg, new JSONArray(WidgetStore.pending(c)), day, day.equals(cfg.optString("date")));
            double goal = cfg.getDouble("goal");
            int pct = goal > 0 ? Math.min(100, (int) Math.round(100.0 * total / goal)) : 0;
            NumberFormat fmt = NumberFormat.getInstance(Locale.forLanguageTag("pt-BR"));
            String unit = cfg.getString("unit");
            String progress = progressLabel(fmt, total, goal, unit);
            String dose = fmt.format(cfg.getDouble("doseMl"));
            String name = cfg.getString("name");
            views.setTextViewText(R.id.water_name, name);
            views.setTextViewText(R.id.water_title, c.getString(R.string.water_dose, dose));
            views.setContentDescription(R.id.water_button, c.getString(R.string.water_description,
                    name, dose, fmt.format(total), fmt.format(goal), unit));
            views.setTextViewText(R.id.water_progress, progress);
            views.setProgressBar(R.id.water_bar, 100, pct, false);
            tap = PendingIntent.getBroadcast(c, 0, new Intent(c, WaterWidget.class).setAction(ADD).setData(android.net.Uri.fromParts("monk", cfg.getString("id"), null)).putExtra("id", cfg.getString("id")), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        } else {
            views.setTextViewText(R.id.water_title, c.getString(R.string.water_empty));
            views.setContentDescription(R.id.water_button, c.getString(R.string.water_setup_description));
            views.setTextViewText(R.id.water_progress, c.getString(R.string.water_setup));
            views.setProgressBar(R.id.water_bar, 100, 0, false);
            tap = PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        }
        views.setOnClickPendingIntent(R.id.water_button, tap);
        return views;
    }

    static String volumeUnit(String unit) {
        return unit.trim().toLowerCase(Locale.ROOT).startsWith("m") ? "ml" : "L";
    }

    private static String progressLabel(NumberFormat fmt, double total, double goal, String unit) {
        // The diary accepts both abbreviations and full Portuguese volume units.
        String suffix = " " + volumeUnit(unit);
        String prefix = total >= goal ? "✓ " : "";
        String current = prefix + fmt.format(total);
        String target = fmt.format(goal);
        String full = current + " / " + target + suffix;
        if (full.length() <= 16) return full;
        // Keep the amount exact at minimum width. Accessibility always includes the goal.
        String compact = (current + "/" + target + suffix).replace(".", "");
        return compact.length() <= 16 ? compact : current + suffix;
    }

    static RemoteViews expandedView(RemoteViews compact, boolean active) {
        RemoteViews tall = new RemoteViews(compact);
        tall.setViewVisibility(R.id.water_name, active ? View.VISIBLE : View.GONE);
        tall.setViewLayoutHeight(R.id.water_action, 34, TypedValue.COMPLEX_UNIT_DIP);
        tall.setViewLayoutHeight(R.id.water_progress, 26, TypedValue.COMPLEX_UNIT_DIP);
        return tall;
    }
}
