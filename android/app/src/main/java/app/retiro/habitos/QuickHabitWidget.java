package app.retiro.habitos;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.view.View;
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

public class QuickHabitWidget extends AppWidgetProvider {
    private static final String TAP = "app.retiro.habitos.QUICK_HABIT_TAP";
    private static final int[] ROW_IDS = {R.id.quick_row_0, R.id.quick_row_1, R.id.quick_row_2};
    private static final int[] NAME_IDS = {R.id.quick_name_0, R.id.quick_name_1, R.id.quick_name_2};
    private static final int[] ACTION_IDS = {R.id.quick_action_0, R.id.quick_action_1, R.id.quick_action_2};

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("quick-widget", 0);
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

    private static double itemTotal(JSONObject item, JSONArray taps, String day, boolean sameDay) throws JSONException {
        String id = item.getString("id");
        String unit = item.getString("unit");
        double total = sameDay ? item.optDouble("total", 0) : 0;
        double floor = 0;
        for (int i = 0; i < taps.length(); i++) {
            JSONObject tap = taps.getJSONObject(i);
            if (!day.equals(tap.getString("day")) || !id.equals(tap.getString("id")) || !unit.equals(tap.getString("unit"))) continue;
            if (tap.optBoolean("floor", false)) floor = Math.max(floor, tap.getDouble("amount"));
            else total += tap.getDouble("amount");
        }
        return Math.max(floor, Math.round(total * 1000) / 1000.0);
    }

    private static synchronized void handleTap(Context c, int slot, String expectedId) {
        try {
            JSONObject cfg = WidgetSchedule.forToday(prefs(c).getString("snapshot", "{}"));
            JSONArray items = cfg.optJSONArray("items");
            if (items == null || slot < 0 || slot >= items.length()) return;
            JSONObject item = items.getJSONObject(slot);
            if (!item.getString("id").equals(expectedId)) { refresh(c); return; }
            String day = LocalDate.now().toString();
            boolean sameDay = day.equals(cfg.optString("date"));
            JSONArray taps = new JSONArray(pending(c));
            String mode = item.optString("mode", "check");
            double current = itemTotal(item, taps, day, sameDay);
            double goal = item.getDouble("goal");
            if (!"dose".equals(mode) && current >= goal) return;
            double amount = "dose".equals(mode) ? item.getDouble("amount") : goal;
            if (current + amount > 1000000) return;
            JSONObject entry = new JSONObject()
                    .put("key", "voice/" + UUID.randomUUID() + "/" + day)
                    .put("day", day)
                    .put("id", item.getString("id"))
                    .put("amount", amount)
                    .put("unit", item.getString("unit"))
                    .put("floor", !"dose".equals(mode));
            taps.put(entry);
            if (prefs(c).edit().putString("pending", taps.toString()).commit()) refresh(c);
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        if (TAP.equals(intent.getAction())) {
            handleTap(c, intent.getIntExtra("slot", -1), intent.getStringExtra("id"));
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
        RemoteViews views = new RemoteViews(c.getPackageName(), R.layout.quick_habit_widget);
        WidgetTheme theme = WidgetTheme.current(c);
        WidgetTheme.tintBg(views, R.id.quick_root, theme.bg);
        views.setTextColor(R.id.quick_title, theme.ink);
        views.setTextColor(R.id.quick_summary, theme.muted);
        WidgetTheme.tintBg(views, R.id.quick_mic_btn, theme.accent);
        WidgetTheme.tintIcon(views, R.id.quick_mic_icon, theme.onAccent);
        views.setTextColor(R.id.quick_mic_label, theme.onAccent);

        PendingIntent openApp = PendingIntent.getActivity(c, 2, new Intent(c, MainActivity.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.quick_header, openApp);
        views.setOnClickPendingIntent(R.id.quick_mic_btn, VoiceWidget.createVoicePendingIntent(c, 3));

        try {
            JSONObject cfg = WidgetSchedule.forToday(prefs(c).getString("snapshot", "{}"));
            JSONArray items = cfg.optJSONArray("items");
            String day = LocalDate.now().toString();
            boolean sameDay = day.equals(cfg.optString("date"));
            JSONArray taps = new JSONArray(pending(c));
            NumberFormat fmt = NumberFormat.getInstance(Locale.forLanguageTag("pt-BR"));

            if (items == null || items.length() == 0) {
                views.setTextViewText(R.id.quick_summary, c.getString(R.string.quick_widget_empty));
                for (int rowId : ROW_IDS) views.setViewVisibility(rowId, View.GONE);
            } else {
                int extraDone = 0;
                int baseDone = sameDay ? cfg.optInt("completed", 0) : 0;
                int totalCount = cfg.optInt("totalCount", items.length());
                for (int i = 0; i < ROW_IDS.length; i++) {
                    if (i < items.length()) {
                        JSONObject item = items.getJSONObject(i);
                        double goal = item.getDouble("goal");
                        double total = itemTotal(item, taps, day, sameDay);
                        boolean wasDone = sameDay && item.optBoolean("done", false);
                        boolean isDone = total >= goal;
                        if (isDone && !wasDone) extraDone++;

                        String mode = item.optString("mode", "check");
                        String name = item.getString("name");
                        String badge;
                        if ("dose".equals(mode)) {
                            badge = (isDone ? "✓ " : "") + "+" + fmt.format(item.optDouble("doseMl", 500)) + " ml";
                            name = name + " · " + fmt.format(total) + "/" + fmt.format(goal) + " " + item.getString("unit");
                        } else {
                            badge = isDone ? c.getString(R.string.quick_widget_done) : c.getString(R.string.quick_widget_mark);
                        }
                        views.setViewVisibility(ROW_IDS[i], View.VISIBLE);
                        WidgetTheme.tintBg(views, ROW_IDS[i], isDone ? theme.cardDone : theme.card);
                        views.setTextViewText(NAME_IDS[i], name);
                        views.setTextColor(NAME_IDS[i], theme.ink);
                        views.setTextViewText(ACTION_IDS[i], badge);
                        views.setTextColor(ACTION_IDS[i], theme.accent);
                        Intent tapIntent = new Intent(c, QuickHabitWidget.class).setAction(TAP).putExtra("slot", i).putExtra("id", item.getString("id"));
                        PendingIntent pi = PendingIntent.getBroadcast(c, 10 + i, tapIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                        views.setOnClickPendingIntent(ROW_IDS[i], pi);
                    } else {
                        views.setViewVisibility(ROW_IDS[i], View.GONE);
                    }
                }
                int shownDone = Math.min(totalCount, baseDone + extraDone);
                views.setTextViewText(R.id.quick_summary, shownDone + " de " + totalCount + " feitos hoje");
            }
            manager.updateAppWidget(component, views);
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }
}
