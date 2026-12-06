package app.retiro.habitos;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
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

public class DiaryWidget extends AppWidgetProvider {
    private static final String TAP = "app.retiro.habitos.DIARY_WIDGET_TAP";
    private static final String EXTRA_ID = "habit_id";

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("diary-widget", 0);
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
            if (p.edit().putString("snapshot", snapshot).putString("pending", remaining.toString()).commit()) {
                refresh(c);
            }
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    private static double itemTotal(JSONObject item, JSONArray taps, String day, boolean sameDay) throws JSONException {
        String id = item.getString("id");
        String unit = item.getString("unit");
        double total = sameDay ? item.optDouble("total", 0) : 0;
        for (int i = 0; i < taps.length(); i++) {
            JSONObject tap = taps.getJSONObject(i);
            if (!day.equals(tap.optString("day")) || !id.equals(tap.optString("id")) || !unit.equals(tap.optString("unit"))) {
                continue;
            }
            if (tap.optBoolean("uncheck", false)) {
                total = 0;
            } else if (tap.optBoolean("floor", false)) {
                total = Math.max(total, tap.optDouble("amount", 0));
            } else {
                total += tap.optDouble("amount", 0);
            }
        }
        return Math.max(0, Math.round(total * 1000) / 1000.0);
    }

    /** Returns +1 if pending widget taps completed this habit today, -1 if unchecked, else 0. */
    static synchronized int todayDoneDelta(Context c, String habitId, String day) {
        try {
            JSONObject cfg = WidgetSchedule.forToday(prefs(c).getString("snapshot", "{}"));
            JSONArray items = cfg.optJSONArray("items");
            if (items == null) return 0;
            boolean sameDay = day.equals(cfg.optString("date"));
            JSONArray taps = new JSONArray(pending(c));
            if (taps.length() == 0) return 0;
            for (int i = 0; i < items.length(); i++) {
                JSONObject item = items.getJSONObject(i);
                if (!habitId.equals(item.optString("id"))) continue;
                double goal = item.optDouble("goal", 1);
                boolean baseDone = sameDay && item.optDouble("total", 0) >= goal;
                boolean nowDone = itemTotal(item, taps, day, sameDay) >= goal;
                if (nowDone && !baseDone) return 1;
                if (!nowDone && baseDone) return -1;
                return 0;
            }
        } catch (JSONException ignored) { }
        return 0;
    }

    private static synchronized void handleTap(Context c, String expectedId) {
        if (expectedId == null || expectedId.isEmpty()) return;
        try {
            JSONObject cfg = WidgetSchedule.forToday(prefs(c).getString("snapshot", "{}"));
            JSONArray items = cfg.optJSONArray("items");
            if (items == null) return;
            JSONObject item = null;
            for (int i = 0; i < items.length(); i++) {
                JSONObject candidate = items.getJSONObject(i);
                if (expectedId.equals(candidate.optString("id"))) {
                    item = candidate;
                    break;
                }
            }
            if (item == null) {
                refresh(c);
                return;
            }
            String day = LocalDate.now().toString();
            boolean sameDay = day.equals(cfg.optString("date"));
            JSONArray taps = new JSONArray(pending(c));
            String mode = item.optString("mode", "check");
            double current = itemTotal(item, taps, day, sameDay);
            double goal = item.optDouble("goal", 1);
            String unit = item.optString("unit", "vez");

            JSONObject entry = new JSONObject()
                    .put("day", day)
                    .put("id", expectedId)
                    .put("unit", unit);

            if ("dose".equals(mode)) {
                double amount = item.optDouble("amount", 0.5);
                if (current + amount > 1000000) return;
                entry.put("key", "voice/" + UUID.randomUUID() + "/" + day)
                        .put("amount", amount)
                        .put("floor", false);
            } else if (current >= goal) {
                entry.put("key", "uncheck/" + UUID.randomUUID() + "/" + day)
                        .put("amount", 0)
                        .put("uncheck", true);
            } else {
                entry.put("key", "voice/" + UUID.randomUUID() + "/" + day)
                        .put("amount", goal)
                        .put("floor", true);
            }

            taps.put(entry);
            if (prefs(c).edit().putString("pending", taps.toString()).commit()) {
                refresh(c);
                HabitRingsWidget.refresh(c);
            }
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    private static boolean isDark(Context c) {
        int mode = c.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return mode == Configuration.UI_MODE_NIGHT_YES;
    }

    private static int resolveTone(JSONObject item, String iconKey, boolean dark) {
        String custom = item.optString(dark ? "darkColor" : "lightColor", "");
        if (!custom.isEmpty()) {
            try { return Color.parseColor(custom); }
            catch (IllegalArgumentException ignored) { }
        }
        return toneColor(iconKey, dark);
    }

    private static int toneColor(String iconKey, boolean dark) {
        if (iconKey == null) return dark ? 0xFF6EC4FF : 0xFF1D74D8;
        switch (iconKey) {
            case "water": return dark ? 0xFF56CCF2 : 0xFF0284C7;
            case "fitness": return dark ? 0xFFFB7192 : 0xFFD94868;
            case "study": return dark ? 0xFF9398FF : 0xFF4F46E5;
            case "book": return dark ? 0xFFF6C465 : 0xFFB86A0B;
            case "sun": return dark ? 0xFF4DE0D6 : 0xFF0D8A8A;
            case "meditate":
            case "leaf":
            case "utensils": return dark ? 0xFF52E3B6 : 0xFF0E8A6C;
            case "pause": return dark ? 0xFFC09EFF : 0xFF7C4DFF;
            case "journal": return dark ? 0xFFF48FB8 : 0xFFC44B86;
            case "moon": return dark ? 0xFF7AB8FF : 0xFF2563EB;
            default: return dark ? 0xFF6EC4FF : 0xFF1D74D8;
        }
    }

    private static int iconResource(String key) {
        if (key == null) return R.drawable.ic_habit_spark;
        switch (key) {
            case "water": return R.drawable.ic_habit_water;
            case "fitness": return R.drawable.ic_habit_fitness;
            case "book": return R.drawable.ic_habit_book;
            case "meditate":
            case "leaf": return R.drawable.ic_habit_leaf;
            case "sun": return R.drawable.ic_habit_sun;
            case "study": return R.drawable.ic_habit_study;
            case "utensils": return R.drawable.ic_habit_utensils;
            case "journal": return R.drawable.ic_habit_journal;
            case "moon": return R.drawable.ic_habit_moon;
            case "pause": return R.drawable.ic_habit_pause;
            default: return R.drawable.ic_habit_spark;
        }
    }

    private static Bitmap renderIconJewel(Context c, String iconKey, int tone, boolean dark) {
        final int size = 102;
        Bitmap bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bmp);
        Paint bg = new Paint(Paint.ANTI_ALIAS_FLAG);
        bg.setStyle(Paint.Style.FILL);
        bg.setColor(Color.argb(dark ? 48 : 34, Color.red(tone), Color.green(tone), Color.blue(tone)));
        canvas.drawRoundRect(new RectF(2f, 2f, size - 2f, size - 2f), 28f, 28f, bg);

        Drawable d = c.getDrawable(iconResource(iconKey));
        if (d != null) {
            Drawable m = d.mutate();
            m.setTint(tone);
            int iconSize = 54;
            int offset = (size - iconSize) / 2;
            m.setBounds(offset, offset, offset + iconSize, offset + iconSize);
            m.draw(canvas);
        }
        return bmp;
    }

    private static Bitmap renderCheckCircle(boolean done, boolean dose, float ratio, int tone, int trackColor, int onToneColor) {
        final int size = 114;
        final float stroke = 8.5f;
        final float inset = stroke / 2f + 7f;
        Bitmap bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bmp);
        RectF bounds = new RectF(inset, inset, size - inset, size - inset);

        if (done) {
            Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
            fill.setStyle(Paint.Style.FILL);
            fill.setColor(tone);
            canvas.drawOval(bounds, fill);

            Paint check = new Paint(Paint.ANTI_ALIAS_FLAG);
            check.setStyle(Paint.Style.STROKE);
            check.setStrokeWidth(9.5f);
            check.setStrokeCap(Paint.Cap.ROUND);
            check.setStrokeJoin(Paint.Join.ROUND);
            check.setColor(onToneColor);
            Path p = new Path();
            p.moveTo(size * 0.30f, size * 0.51f);
            p.lineTo(size * 0.44f, size * 0.65f);
            p.lineTo(size * 0.71f, size * 0.37f);
            canvas.drawPath(p, check);
            return bmp;
        }

        Paint track = new Paint(Paint.ANTI_ALIAS_FLAG);
        track.setStyle(Paint.Style.STROKE);
        track.setStrokeWidth(stroke);
        track.setColor(trackColor);
        canvas.drawOval(bounds, track);

        if (dose) {
            if (ratio > 0f) {
                Paint arc = new Paint(Paint.ANTI_ALIAS_FLAG);
                arc.setStyle(Paint.Style.STROKE);
                arc.setStrokeWidth(stroke);
                arc.setStrokeCap(Paint.Cap.ROUND);
                arc.setColor(tone);
                canvas.drawArc(bounds, -90f, Math.max(14f, 360f * Math.min(1f, ratio)), false, arc);
            }
            Paint plus = new Paint(Paint.ANTI_ALIAS_FLAG);
            plus.setStyle(Paint.Style.STROKE);
            plus.setStrokeWidth(7.5f);
            plus.setStrokeCap(Paint.Cap.ROUND);
            plus.setColor(tone);
            float mid = size / 2f;
            float arm = size * 0.16f;
            canvas.drawLine(mid - arm, mid, mid + arm, mid, plus);
            canvas.drawLine(mid, mid - arm, mid, mid + arm, plus);
        }
        return bmp;
    }

    private static Bitmap renderHeaderRing(int done, int total, int trackColor, int accentColor, int textColor) {
        final int size = 120;
        final float stroke = 10f;
        final float inset = stroke / 2f + 6f;
        Bitmap bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bmp);
        RectF bounds = new RectF(inset, inset, size - inset, size - inset);

        Paint track = new Paint(Paint.ANTI_ALIAS_FLAG);
        track.setStyle(Paint.Style.STROKE);
        track.setStrokeWidth(stroke);
        track.setColor(trackColor);
        canvas.drawOval(bounds, track);

        int pct = total > 0 ? Math.min(100, Math.round(100f * done / total)) : 0;
        if (pct > 0) {
            Paint arc = new Paint(Paint.ANTI_ALIAS_FLAG);
            arc.setStyle(Paint.Style.STROKE);
            arc.setStrokeWidth(stroke);
            arc.setStrokeCap(Paint.Cap.ROUND);
            arc.setColor(accentColor);
            canvas.drawArc(bounds, -90f, pct >= 100 ? 360f : Math.max(14f, 3.6f * pct), false, arc);
        }

        Paint label = new Paint(Paint.ANTI_ALIAS_FLAG);
        label.setColor(textColor);
        label.setTextAlign(Paint.Align.CENTER);
        label.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        label.setTextSize(30f);
        Paint.FontMetrics fm = label.getFontMetrics();
        float baseline = size / 2f - (fm.ascent + fm.descent) / 2f;
        canvas.drawText(pct + "%", size / 2f, baseline, label);
        return bmp;
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        if (TAP.equals(intent.getAction())) {
            handleTap(c, intent.getStringExtra(EXTRA_ID));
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
        ComponentName component = new ComponentName(c, DiaryWidget.class);
        if (manager.getAppWidgetIds(component).length == 0) return;

        RemoteViews views = new RemoteViews(c.getPackageName(), R.layout.diary_widget);
        PendingIntent openApp = PendingIntent.getActivity(
                c, 5, new Intent(c, MainActivity.class),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.diary_header, openApp);
        views.setOnClickPendingIntent(R.id.diary_empty, openApp);

        Intent tapTemplate = new Intent(c, DiaryWidget.class).setAction(TAP);
        PendingIntent tapPending = PendingIntent.getBroadcast(
                c, 6, tapTemplate,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE);
        views.setPendingIntentTemplate(R.id.diary_list, tapPending);

        boolean dark = isDark(c);
        int trackColor = c.getColor(R.color.rings_track);
        int accentColor = c.getColor(R.color.rings_accent);
        int textColor = c.getColor(R.color.rings_count);
        int onToneColor = dark ? 0xFF071320 : 0xFFFFFFFF;

        try {
            JSONObject cfg = WidgetSchedule.forToday(prefs(c).getString("snapshot", "{}"));
            JSONArray items = cfg.optJSONArray("items");
            String day = LocalDate.now().toString();
            boolean sameDay = day.equals(cfg.optString("date"));
            JSONArray taps = new JSONArray(pending(c));
            NumberFormat fmt = NumberFormat.getInstance(Locale.forLanguageTag("pt-BR"));

            if (items == null || items.length() == 0) {
                views.setViewVisibility(R.id.diary_list, View.GONE);
                views.setViewVisibility(R.id.diary_empty, View.VISIBLE);
                views.setTextViewText(R.id.diary_summary, "Nenhum hábito para hoje");
                views.setImageViewBitmap(R.id.diary_progress_ring, renderHeaderRing(0, 0, trackColor, accentColor, textColor));
            } else {
                views.setViewVisibility(R.id.diary_list, View.VISIBLE);
                views.setViewVisibility(R.id.diary_empty, View.GONE);

                int doneCount = 0;
                RemoteViews.RemoteCollectionItems.Builder listBuilder = new RemoteViews.RemoteCollectionItems.Builder();
                for (int i = 0; i < items.length(); i++) {
                    JSONObject item = items.getJSONObject(i);
                    String id = item.getString("id");
                    String name = item.getString("name");
                    String mode = item.optString("mode", "check");
                    String iconKey = item.optString("icon", "spark");
                    String unit = item.optString("unit", "vez");
                    double goal = item.optDouble("goal", 1);
                    double total = itemTotal(item, taps, day, sameDay);
                    boolean isDose = "dose".equals(mode);
                    boolean isDone = total >= goal;
                    if (isDone) doneCount++;

                    String subtitle;
                    if (isDose) {
                        double doseMl = item.optDouble("doseMl", 500);
                        subtitle = fmt.format(total) + " / " + fmt.format(goal) + " " + unit
                                + (isDone ? " · Concluído" : " · +" + fmt.format(doseMl) + " ml");
                    } else if (isDone) {
                        subtitle = c.getString(R.string.diary_widget_done_today);
                    } else if ("avoid".equals(mode)) {
                        subtitle = "Evitar durante o dia";
                    } else if ("target".equals(mode) || "count".equals(mode)) {
                        subtitle = fmt.format(goal) + " " + unit + " por dia";
                    } else {
                        subtitle = "Uma vez ao dia";
                    }

                    int tone = resolveTone(item, iconKey, dark);
                    float ratio = goal > 0 ? (float) Math.min(1.0, total / goal) : 0f;

                    RemoteViews row = new RemoteViews(c.getPackageName(), R.layout.diary_widget_row);
                    row.setInt(R.id.diary_row_root, "setBackgroundResource",
                            isDone ? R.drawable.widget_diary_card_done : R.drawable.widget_diary_card);
                    row.setImageViewBitmap(R.id.diary_row_icon, renderIconJewel(c, iconKey, tone, dark));
                    row.setTextViewText(R.id.diary_row_name, name);
                    row.setTextViewText(R.id.diary_row_sub, subtitle);
                    row.setTextColor(R.id.diary_row_sub, isDone ? tone : c.getColor(R.color.rings_label));
                    row.setImageViewBitmap(R.id.diary_row_check,
                            renderCheckCircle(isDone, isDose, ratio, tone, trackColor, onToneColor));

                    Intent fillIn = new Intent().putExtra(EXTRA_ID, id);
                    row.setOnClickFillInIntent(R.id.diary_row_check, fillIn);
                    row.setOnClickFillInIntent(R.id.diary_row_root, fillIn);
                    row.setContentDescription(R.id.diary_row_check,
                            isDose ? "Adicionar dose em " + name : (isDone ? "Desmarcar " : "Concluir ") + name);

                    listBuilder.addItem(i, row);
                }
                listBuilder.setHasStableIds(false);
                listBuilder.setViewTypeCount(1);
                views.setRemoteAdapter(R.id.diary_list, listBuilder.build());
                views.setTextViewText(R.id.diary_summary,
                        doneCount == items.length()
                                ? "Tudo concluído hoje (" + doneCount + "/" + items.length() + ")"
                                : doneCount + " de " + items.length() + " feitos hoje");
                views.setImageViewBitmap(R.id.diary_progress_ring,
                        renderHeaderRing(doneCount, items.length(), trackColor, accentColor, textColor));
            }
            manager.updateAppWidget(component, views);
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }
}
