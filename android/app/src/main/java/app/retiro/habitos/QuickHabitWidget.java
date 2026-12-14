package app.retiro.habitos;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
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

public class QuickHabitWidget extends AppWidgetProvider {
    private static final String TAP = "app.retiro.habitos.QUICK_HABIT_TAP";
    private static final int[] ROW_IDS = {R.id.quick_row_0, R.id.quick_row_1, R.id.quick_row_2};
    private static final int[] NAME_IDS = {R.id.quick_name_0, R.id.quick_name_1, R.id.quick_name_2};
    private static final int[] PROGRESS_IDS = {R.id.quick_progress_0, R.id.quick_progress_1, R.id.quick_progress_2};
    private static final int[] ACTION_IDS = {R.id.quick_action_0, R.id.quick_action_1, R.id.quick_action_2};

    @Override
    public void onReceive(Context c, Intent intent) {
        if (TAP.equals(intent.getAction())) {
            if (!WidgetStore.tap(c, "quick", intent.getIntExtra("slot", -1), intent.getStringExtra("id"), intent.getData())) refresh(c);
        } else {
            super.onReceive(c, intent);
        }
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager manager, int[] ids) {
        refresh(c);
    }

    static synchronized void refresh(Context c) {
        AppWidgetManager manager = AppWidgetManager.getInstance(c);
        ComponentName component = new ComponentName(c, QuickHabitWidget.class);
        if (manager.getAppWidgetIds(component).length == 0) return;
        try {
            JSONObject cfg = WidgetStore.today(c, "quick");
            JSONArray taps = new JSONArray(WidgetStore.pending(c));
            manager.updateAppWidget(component, new RemoteViews(layouts(c, cfg, taps, LocalDate.now().toString())));
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    static boolean isBinary(String mode) {
        return "check".equals(mode) || "avoid".equals(mode);
    }

    // PendingIntent identity includes the action the user saw, even after a refresh.
    static Uri actionUri(JSONObject item, String day, boolean done) throws JSONException {
        String mode = item.optString("mode", "check");
        String action = isBinary(mode) && done ? mode + "-undo" : mode;
        return new Uri.Builder().scheme("monk").authority("quick").appendPath(item.getString("id"))
                .appendPath(day).appendPath(action).appendPath(item.getString("unit"))
                .appendPath(item.getString("goal")).appendPath(item.optString("amount")).build();
    }

    static Map<SizeF, RemoteViews> layouts(Context c, JSONObject cfg, JSONArray taps, String day) throws JSONException {
        WidgetTheme theme = WidgetTheme.current(c);
        PendingIntent open = PendingIntent.getActivity(c, 2, new Intent(c, MainActivity.class),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        PendingIntent mic = VoiceWidget.createVoicePendingIntent(c, 3);
        RemoteViews compact = layout(c, theme, open, mic, true);
        RemoteViews regular = layout(c, theme, open, mic, false);
        RemoteViews[] layouts = {compact, regular};
        JSONArray items = cfg.optJSONArray("items");
        int count = items == null ? 0 : items.length();
        boolean sameDay = day.equals(cfg.optString("date"));
        int completed = sameDay ? cfg.optInt("completed", 0) : 0;
        int goals = cfg.optInt("totalCount", count);
        NumberFormat fmt = NumberFormat.getInstance(Locale.forLanguageTag("pt-BR"));
        fmt.setGroupingUsed(false);

        for (int i = 0; i < count; i++) {
            JSONObject item = items.getJSONObject(i);
            double total = WidgetStore.total(item, taps, day, sameDay);
            double goal = item.getDouble("goal");
            boolean done = total >= goal;
            boolean tracking = item.optBoolean("trackingOnly");
            if (!tracking && !item.has("weeklyGoal")) {
                completed += (done ? 1 : 0) - (sameDay && item.optBoolean("done") ? 1 : 0);
            }
            if (i >= ROW_IDS.length) continue;
            String mode = item.optString("mode", "check");
            String name = item.getString("name");
            String progress = "";
            String badge;
            String description;
            PendingIntent tap = open;
            if (isBinary(mode)) {
                badge = done ? c.getString(R.string.quick_undo)
                        : tracking ? "Registrar" : c.getString(R.string.quick_widget_mark);
                description = (done ? "Desfazer registro de " : badge + " ") + name;
            } else {
                String unit = item.getString("unit");
                String displayUnit = "dose".equals(mode) ? WaterWidget.volumeUnit(unit) : unit;
                progress = fmt.format(total) + "/" + fmt.format(goal) + " " + displayUnit;
                if ("dose".equals(mode)) {
                    double ml = item.optDouble("doseMl", 500);
                    badge = ml >= 10000 ? "+" + fmt.format(ml / 1000) + " L"
                            : c.getString(R.string.water_dose, fmt.format(ml));
                } else if ("count".equals(mode)) {
                    badge = "+1";
                } else {
                    badge = c.getString(done ? R.string.quick_widget_done : R.string.quick_widget_mark);
                }
                description = name + ". " + fmt.format(total) + " de " + fmt.format(goal) + " " + unit + ". " + (done && "target".equals(mode)
                        ? "Meta atingida. Abrir Diário" : badge);
            }

            // A completed numerical target may contain earlier partial progress.
            // Open the diary for correction instead of clearing those contributions.
            if (!done || !"target".equals(mode)) {
                Intent action = new Intent(c, QuickHabitWidget.class).setAction(TAP)
                        .setData(actionUri(item, day, done)).putExtra("slot", i).putExtra("id", item.getString("id"));
                tap = PendingIntent.getBroadcast(c, 10 + i, action,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            }
            int card = done ? theme.cardDone : theme.card;
            int actionColor = theme.actionText(card);
            for (RemoteViews views : layouts) {
                WidgetTheme.tintBg(views, ROW_IDS[i], card);
                views.setTextViewText(NAME_IDS[i], name);
                views.setTextColor(NAME_IDS[i], theme.ink);
                // Reserve a separate line for the amount even with large system fonts.
                views.setViewLayoutHeight(NAME_IDS[i], progress.isEmpty() ? 46 : 26, TypedValue.COMPLEX_UNIT_DIP);
                views.setTextViewText(PROGRESS_IDS[i], progress);
                views.setTextColor(PROGRESS_IDS[i], theme.muted);
                views.setViewVisibility(PROGRESS_IDS[i], progress.isEmpty() ? View.GONE : View.VISIBLE);
                views.setTextViewText(ACTION_IDS[i], badge);
                views.setTextColor(ACTION_IDS[i], actionColor);
                views.setContentDescription(ROW_IDS[i], description);
                views.setOnClickPendingIntent(ROW_IDS[i], tap);
            }
        }
        int shown = Math.max(0, Math.min(goals, completed));
        String summary = count == 0 ? c.getString(R.string.quick_widget_empty)
                : goals == 0 ? "Sem metas previstas" : shown + " de " + goals + " feitos hoje";
        regular.setTextViewText(R.id.quick_summary, summary);
        compact.setTextViewText(R.id.quick_summary, goals == 0 ? c.getString(R.string.quick_open) : shown + "/" + goals);
        for (RemoteViews views : layouts) {
            views.setContentDescription(R.id.quick_header, count == 0 ? summary : summary + ". Abrir Diário");
            views.setViewVisibility(R.id.quick_empty, count == 0 ? View.VISIBLE : View.GONE);
            for (int i = 0; i < ROW_IDS.length; i++) {
                views.setViewVisibility(ROW_IDS[i], i < count ? View.VISIBLE : View.GONE);
            }
        }
        return Map.of(new SizeF(220, 144), compact, new SizeF(220, 224), regular);
    }

    private static RemoteViews layout(Context c, WidgetTheme theme, PendingIntent open, PendingIntent mic, boolean compact) {
        RemoteViews views = new RemoteViews(c.getPackageName(),
                compact ? R.layout.quick_habit_widget_short : R.layout.quick_habit_widget);
        WidgetTheme.tintBg(views, R.id.quick_root, theme.bg);
        WidgetTheme.tintBg(views, R.id.quick_empty, theme.card);
        views.setTextColor(R.id.quick_empty, theme.ink);
        views.setTextColor(R.id.quick_title, theme.ink);
        views.setTextColor(R.id.quick_summary, theme.muted);
        WidgetTheme.tintBg(views, R.id.quick_mic_btn, theme.accent);
        WidgetTheme.tintIcon(views, compact ? R.id.quick_mic_btn : R.id.quick_mic_icon, theme.onAccent);
        if (!compact) {
            views.setTextColor(R.id.quick_mic_label, theme.onAccent);
            for (int i = 1; i < ROW_IDS.length; i++) {
                views.setViewLayoutMargin(ROW_IDS[i], RemoteViews.MARGIN_TOP, 4, TypedValue.COMPLEX_UNIT_DIP);
            }
        }
        views.setOnClickPendingIntent(R.id.quick_header, open);
        views.setOnClickPendingIntent(R.id.quick_empty, open);
        views.setOnClickPendingIntent(R.id.quick_mic_btn, mic);
        return views;
    }
}
