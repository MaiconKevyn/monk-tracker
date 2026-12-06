package app.retiro.habitos;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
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

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("rings-widget", 0);
    }

    static synchronized void publish(Context c, String snapshot) {
        SharedPreferences p = prefs(c);
        if (snapshot.equals(p.getString("snapshot", "{}"))) return;
        if (p.edit().putString("snapshot", snapshot).commit()) refresh(c);
    }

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

    private static boolean isSameWeek(JSONObject cfg) {
        String start = cfg.optString("weekStart", "");
        String end = cfg.optString("weekEnd", "");
        if (start.isEmpty() || end.isEmpty()) return true;
        String now = LocalDate.now().toString();
        return now.compareTo(start) >= 0 && now.compareTo(end) <= 0;
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager manager, int[] ids) {
        refresh(c);
    }

    static synchronized void refresh(Context c) {
        AppWidgetManager manager = AppWidgetManager.getInstance(c);
        ComponentName component = new ComponentName(c, HabitRingsWidget.class);
        if (manager.getAppWidgetIds(component).length == 0) return;

        RemoteViews views = new RemoteViews(c.getPackageName(), R.layout.habit_rings_widget);
        PendingIntent openApp = PendingIntent.getActivity(
                c, 4, new Intent(c, MainActivity.class),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.rings_root, openApp);

        WidgetTheme theme = WidgetTheme.current(c);
        int trackColor = theme.track;
        int defaultAccent = theme.accent;
        boolean dark = theme.dark;

        WidgetTheme.tintBg(views, R.id.rings_root, theme.bg);
        WidgetTheme.tintIcon(views, R.id.rings_cycle_icon, theme.accent);
        views.setTextColor(R.id.rings_title, theme.ink);
        views.setTextColor(R.id.rings_period, theme.muted);
        views.setTextColor(R.id.rings_sub, theme.muted);
        views.setTextColor(R.id.rings_empty, theme.muted);

        try {
            JSONObject cfg = new JSONObject(prefs(c).getString("snapshot", "{}"));
            JSONArray items = cfg.optJSONArray("items");
            boolean sameWeek = isSameWeek(cfg);

            if (items == null || items.length() == 0) {
                views.setViewVisibility(R.id.rings_empty, View.VISIBLE);
                views.setViewVisibility(R.id.rings_grid, View.GONE);
                views.setTextViewText(R.id.rings_sub, "0 METAS");
            } else {
                views.setViewVisibility(R.id.rings_empty, View.GONE);
                views.setViewVisibility(R.id.rings_grid, View.VISIBLE);

                int shownCount = Math.min(SLOT_IDS.length, items.length());
                int sumDone = 0;
                int sumTotal = 0;
                int totalDelta = 0;
                String todayStr = LocalDate.now().toString();
                for (int i = 0; i < SLOT_IDS.length; i++) {
                    if (i < shownCount) {
                        JSONObject item = items.getJSONObject(i);
                        int total = Math.max(1, item.optInt("total", 7));
                        int delta = sameWeek ? DiaryWidget.todayDoneDelta(c, item.optString("id", ""), todayStr) : 0;
                        int done = sameWeek ? Math.max(0, Math.min(total, item.optInt("done", 0) + delta)) : 0;
                        totalDelta += delta;
                        sumDone += done;
                        sumTotal += total;
                        String label = item.optString("label", item.optString("name", ""));
                        String fullName = item.optString("name", label);
                        String iconKey = item.optString("icon", "spark");
                        String badge = item.optString("badge", "");

                        String tint = item.optString(dark ? "darkColor" : "lightColor");
                        int accentColor = tint.matches("#[0-9a-fA-F]{6}") ? Color.parseColor(tint) : defaultAccent;
                        views.setViewVisibility(SLOT_IDS[i], View.VISIBLE);
                        views.setImageViewBitmap(IMG_IDS[i], renderRing(c, done, total, iconKey, badge, trackColor, accentColor));
                        views.setTextViewText(LABEL_IDS[i], label);
                        views.setTextColor(LABEL_IDS[i], theme.muted);
                        views.setTextViewText(COUNT_IDS[i], done + "/" + total);
                        views.setTextColor(COUNT_IDS[i], theme.ink);
                        views.setContentDescription(SLOT_IDS[i], fullName + ": " + done + " de " + total + " dias esta semana");
                    } else {
                        views.setViewVisibility(SLOT_IDS[i], View.GONE);
                    }
                }
                int weekDone = sameWeek ? Math.max(0, cfg.optInt("weekDone", sumDone) + totalDelta) : 0;
                int weekEligible = sameWeek ? cfg.optInt("weekEligible", sumTotal) : sumTotal;
                views.setTextViewText(R.id.rings_sub, weekDone + "/" + Math.max(1, weekEligible) + " METAS");
            }
            manager.updateAppWidget(component, views);
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }
}
