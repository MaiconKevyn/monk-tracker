package app.retiro.habitos;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import java.time.temporal.TemporalAdjusters;
import java.util.HashMap;
import java.util.Map;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.util.SizeF;
import android.view.View;
import android.widget.RemoteViews;
import java.time.LocalDate;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public class HabitRingsWidget extends AppWidgetProvider {
    private static final int[] SLOT_IDS = {R.id.ring_slot_0, R.id.ring_slot_1, R.id.ring_slot_2, R.id.ring_slot_3};
    private static final int[] IMG_IDS = {R.id.ring_img_0, R.id.ring_img_1, R.id.ring_img_2, R.id.ring_img_3};
    private static final int[] LABEL_IDS = {R.id.ring_label_0, R.id.ring_label_1, R.id.ring_label_2, R.id.ring_label_3};
    private static final int[] COUNT_IDS = {R.id.ring_count_0, R.id.ring_count_1, R.id.ring_count_2, R.id.ring_count_3};

    private static Bitmap renderRing(Context c, int done, int total, String iconKey, String badge, int trackColor, int accentColor) {
        final int size = 192;
        final float stroke = 16f;
        final float inset = stroke / 2f + 6f;
        Bitmap bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bmp);
        RectF bounds = new RectF(inset, inset, size - inset, size - inset);

        Paint track = new Paint(Paint.ANTI_ALIAS_FLAG);
        track.setStyle(Paint.Style.STROKE);
        track.setStrokeWidth(stroke);
        track.setColor(trackColor);
        canvas.drawOval(bounds, track);

        float ratio = total > 0 ? Math.max(0f, Math.min(1f, (float) done / (float) total)) : 0f;
        if (ratio > 0f) {
            Paint arc = new Paint(Paint.ANTI_ALIAS_FLAG);
            arc.setStyle(Paint.Style.STROKE);
            arc.setStrokeWidth(stroke);
            arc.setStrokeCap(Paint.Cap.ROUND);
            arc.setColor(accentColor);
            float sweep = ratio >= 0.999f ? 360f : Math.max(12f, 360f * ratio);
            canvas.drawArc(bounds, -90f, sweep, false, arc);
        }

        if (badge != null && !badge.isEmpty()) {
            Paint text = new Paint(Paint.ANTI_ALIAS_FLAG);
            text.setColor(accentColor);
            text.setTextAlign(Paint.Align.CENTER);
            text.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
            text.setTextSize(badge.length() <= 2 ? 56f : 62f);
            Paint.FontMetrics fm = text.getFontMetrics();
            float baseline = size / 2f - (fm.ascent + fm.descent) / 2f;
            canvas.drawText(badge, size / 2f, baseline, text);
            return bmp;
        }

        Drawable icon = c.getDrawable(HabitIcons.drawable(iconKey));
        if (icon != null) {
            Drawable mutated = icon.mutate();
            mutated.setTint(accentColor);
            int iconSize = 68;
            int left = (size - iconSize) / 2;
            mutated.setBounds(left, left, left + iconSize, left + iconSize);
            mutated.draw(canvas);
        }
        return bmp;
    }

    /** Project the saved report through today, including taps made while the app is closed. */
    private static final class WeekProgress {
        final boolean sameWeek;
        final Map<String, Integer> deltas = new HashMap<>();
        int done, eligible;

        WeekProgress(Context c, JSONObject report, LocalDate today) throws JSONException {
            LocalDate saved = LocalDate.parse(report.optString("date", today.toString()));
            LocalDate savedStart = LocalDate.parse(report.optString("weekStart", saved.toString()));
            LocalDate start = today.with(TemporalAdjusters.previousOrSame(savedStart.getDayOfWeek()));
            sameWeek = start.equals(savedStart);
            done = sameWeek ? report.optInt("weekDone") : 0;
            eligible = sameWeek ? report.optInt("weekEligible") : 0;
            JSONArray taps = new JSONArray(WidgetStore.pending(c));
            if (sameWeek && today.equals(saved) && taps.length() == 0) return;
            JSONObject diary = new JSONObject(WidgetStore.snapshot(c, "diary"));
            for (LocalDate date = start; !date.isAfter(today); date = date.plusDays(1)) {
                JSONObject cfg = WidgetSchedule.forDate(diary, date);
                JSONArray items = cfg.optJSONArray("items");
                if (items == null) continue;
                if (!sameWeek || date.isAfter(saved)) eligible += cfg.optInt("totalCount", items.length());
                if (taps.length() == 0) continue;
                String day = date.toString();
                boolean hasBase = day.equals(cfg.optString("date"));
                for (int i = 0; i < items.length(); i++) {
                    JSONObject item = items.getJSONObject(i);
                    if (item.optBoolean("trackingOnly")) continue;
                    double goal = item.getDouble("goal");
                    int before = hasBase && item.optDouble("total", 0) >= goal ? 1 : 0;
                    int after = WidgetStore.total(item, taps, day, hasBase) >= goal ? 1 : 0;
                    int delta = after - before;
                    if (delta != 0) {
                        deltas.merge(item.getString("id"), delta, Integer::sum);
                        if (!item.has("weeklyGoal")) done += delta;
                    }
                }
            }
        }
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager manager, int[] ids) {
        refresh(c);
    }

    static synchronized void refresh(Context c) {
        AppWidgetManager manager = AppWidgetManager.getInstance(c);
        ComponentName component = new ComponentName(c, HabitRingsWidget.class);
        if (manager.getAppWidgetIds(component).length == 0) return;

        RemoteViews compact = new RemoteViews(c.getPackageName(), R.layout.habit_rings_widget_short);
        RemoteViews cards = new RemoteViews(c.getPackageName(), R.layout.habit_rings_widget);
        RemoteViews[] layouts = {compact, cards};
        PendingIntent openApp = PendingIntent.getActivity(
                c, 4, new Intent(c, MainActivity.class),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        WidgetTheme theme = WidgetTheme.current(c);
        int trackColor = theme.track;
        int defaultAccent = theme.accent;
        boolean dark = theme.dark;

        for (RemoteViews views : layouts) {
            views.setOnClickPendingIntent(R.id.rings_root, openApp);
            WidgetTheme.tintBg(views, R.id.rings_root, theme.bg);
            WidgetTheme.tintIcon(views, R.id.rings_cycle_icon, theme.accent);
            views.setTextColor(R.id.rings_title, theme.ink);
            views.setTextColor(R.id.rings_sub, theme.muted);
            views.setTextColor(R.id.rings_empty, theme.ink);
        }

        try {
            JSONObject cfg = new JSONObject(WidgetStore.snapshot(c, "rings"));
            JSONArray items = cfg.optJSONArray("items");
            WeekProgress week = new WeekProgress(c, cfg, LocalDate.now());
            if (!week.sameWeek && items != null) {
                JSONArray active = new JSONArray();
                for (int i = 0; i < items.length(); i++) {
                    if (items.getJSONObject(i).optBoolean("active", true)) active.put(items.getJSONObject(i));
                }
                items = active;
            }

            int count = items == null ? 0 : Math.min(SLOT_IDS.length, items.length());
            cards.setViewVisibility(R.id.rings_row_1, count > 2 ? View.VISIBLE : View.GONE);
            for (RemoteViews views : layouts) {
                views.setViewVisibility(R.id.rings_empty, count == 0 ? View.VISIBLE : View.GONE);
                views.setViewVisibility(R.id.rings_grid, count == 0 ? View.GONE : View.VISIBLE);
                views.setViewVisibility(R.id.rings_sub, count == 0 ? View.GONE : View.VISIBLE);
                views.setTextViewText(R.id.rings_sub, c.getString(R.string.rings_summary, week.done + "/" + week.eligible));
                for (int i = 0; i < SLOT_IDS.length; i++) {
                    views.setViewVisibility(SLOT_IDS[i], i < count ? View.VISIBLE : View.GONE);
                }
            }

            for (int i = 0; i < count; i++) {
                JSONObject item = items.getJSONObject(i);
                int total = week.sameWeek ? item.optInt("total", 7) : item.optInt("scheduled", item.optInt("total", 7));
                int delta = week.deltas.getOrDefault(item.getString("id"), 0);
                int done = Math.max(0, Math.min(total, (week.sameWeek ? item.optInt("done") : 0) + delta));
                String label = item.optString("label", item.optString("name", ""));
                String fullName = item.optString("name", label);
                String tint = item.optString(dark ? "darkColor" : "lightColor");
                int accentColor = tint.matches("#[0-9a-fA-F]{6}") ? Color.parseColor(tint) : defaultAccent;
                Bitmap ring = renderRing(c, done, total, item.optString("icon", "spark"),
                        item.optString("badge", ""), trackColor, accentColor);
                WidgetTheme.tintBg(cards, SLOT_IDS[i], theme.card);
                for (RemoteViews views : layouts) {
                    views.setImageViewBitmap(IMG_IDS[i], ring);
                    views.setTextViewText(LABEL_IDS[i], views == cards ? fullName : label);
                    views.setTextColor(LABEL_IDS[i], theme.ink);
                    views.setTextViewText(COUNT_IDS[i], done + "/" + total);
                    views.setTextColor(COUNT_IDS[i], theme.ink);
                    views.setContentDescription(SLOT_IDS[i], fullName + ": " + done + " de " + total + " dias esta semana");
                }
            }
            manager.updateAppWidget(component, new RemoteViews(Map.of(
                    new SizeF(250, 110), compact, new SizeF(250, 224), cards)));
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }
}
