package app.retiro.habitos;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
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
import java.util.Locale;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public class DiaryWidget extends AppWidgetProvider {
    private static final String TAP = "app.retiro.habitos.DIARY_WIDGET_TAP";
    private static final String EXTRA_ID = "habit_id";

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

    private static Bitmap renderIconJewel(Context c, String iconKey, String badge, int tone, boolean dark) {
        final int size = 102;
        Bitmap bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bmp);
        Paint bg = new Paint(Paint.ANTI_ALIAS_FLAG);
        bg.setStyle(Paint.Style.FILL);
        bg.setColor(Color.argb(dark ? 48 : 34, Color.red(tone), Color.green(tone), Color.blue(tone)));
        canvas.drawRoundRect(new RectF(2f, 2f, size - 2f, size - 2f), 28f, 28f, bg);

        if (badge != null && !badge.isEmpty()) {
            Paint text = new Paint(Paint.ANTI_ALIAS_FLAG);
            text.setColor(tone);
            text.setTextAlign(Paint.Align.CENTER);
            text.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
            text.setTextSize(badge.length() <= 2 ? 44f : 48f);
            Paint.FontMetrics fm = text.getFontMetrics();
            float baseline = size / 2f - (fm.ascent + fm.descent) / 2f;
            canvas.drawText(badge, size / 2f, baseline, text);
            return bmp;
        }

        Drawable d = c.getDrawable(HabitIcons.drawable(iconKey));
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
        canvas.drawText(total > 0 ? pct + "%" : "—", size / 2f, baseline, label);
        return bmp;
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        if (TAP.equals(intent.getAction())) {
            WidgetStore.tap(c, "diary", -1, intent.getStringExtra(EXTRA_ID));
        } else if (Intent.ACTION_DATE_CHANGED.equals(intent.getAction()) || Intent.ACTION_TIME_CHANGED.equals(intent.getAction())
                || Intent.ACTION_TIMEZONE_CHANGED.equals(intent.getAction())) {
            WidgetStore.refreshProgress(c);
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

        WidgetTheme theme = WidgetTheme.current(c);
        boolean dark = theme.dark;
        int trackColor = theme.track;
        int accentColor = theme.accent;
        int textColor = theme.ink;
        int onToneColor = theme.onAccent;

        WidgetTheme.tintBg(views, R.id.diary_root, theme.bg);
        views.setTextColor(R.id.diary_title, theme.ink);
        views.setTextColor(R.id.diary_summary, theme.muted);
        views.setTextColor(R.id.diary_empty, theme.muted);

        try {
            JSONObject cfg = WidgetStore.today(c, "diary");
            JSONArray items = cfg.optJSONArray("items");
            String day = LocalDate.now().toString();
            boolean sameDay = day.equals(cfg.optString("date"));
            JSONArray taps = new JSONArray(WidgetStore.pending(c));
            NumberFormat fmt = NumberFormat.getInstance(Locale.forLanguageTag("pt-BR"));

            if (items == null || items.length() == 0) {
                views.setViewVisibility(R.id.diary_list, View.GONE);
                views.setViewVisibility(R.id.diary_empty, View.VISIBLE);
                views.setTextViewText(R.id.diary_summary, "Nenhum hábito para hoje");
                views.setImageViewBitmap(R.id.diary_progress_ring, renderHeaderRing(0, 0, trackColor, accentColor, textColor));
            } else {
                views.setViewVisibility(R.id.diary_list, View.VISIBLE);
                views.setViewVisibility(R.id.diary_empty, View.GONE);

                int doneCount = 0, goalCount = 0;
                Map<String, Bitmap> jewels = new HashMap<>();
                Map<String, Bitmap> marks = new HashMap<>();
                RemoteViews.RemoteCollectionItems.Builder listBuilder = new RemoteViews.RemoteCollectionItems.Builder();
                for (int i = 0; i < items.length(); i++) {
                    JSONObject item = items.getJSONObject(i);
                    String id = item.getString("id");
                    String name = item.getString("name");
                    String mode = item.optString("mode", "check");
                    String iconKey = item.optString("icon", "spark");
                    String badge = item.optString("badge", "");
                    String unit = item.optString("unit", "vez");
                    double goal = item.optDouble("goal", 1);
                    double total = WidgetStore.total(item, taps, day, sameDay);
                    boolean isDose = "dose".equals(mode);
                    boolean isDone = total >= goal;
                    boolean tracking = item.optBoolean("trackingOnly");
                    if (!tracking && !item.has("weeklyGoal")) {
                        goalCount++;
                        if (isDone) doneCount++;
                    }

                    String subtitle;
                    if (tracking) {
                        subtitle = isDone ? "Ocorrência registrada" : "Registrar ocorrência";
                    } else if ("count".equals(mode)) {
                        subtitle = fmt.format(total) + "/" + fmt.format(goal) + " " + unit + " · +1";
                    } else if (isDose) {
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
                    row.setInt(R.id.diary_row_root, "setBackgroundResource", R.drawable.widget_diary_card);
                    WidgetTheme.tintBg(row, R.id.diary_row_root, isDone ? theme.cardDone : theme.card);
                    String jewelKey = iconKey + "/" + tone + "/" + badge;
                    row.setImageViewBitmap(R.id.diary_row_icon, jewels.computeIfAbsent(jewelKey,
                            k -> renderIconJewel(c, iconKey, badge, tone, dark)));
                    row.setTextViewText(R.id.diary_row_name, name);
                    row.setTextColor(R.id.diary_row_name, theme.ink);
                    row.setTextViewText(R.id.diary_row_sub, subtitle);
                    row.setTextColor(R.id.diary_row_sub, isDone ? tone : theme.muted);
                    String markKey = isDone ? "done/" + tone : isDose ? "dose/" + tone + "/" + ratio : "empty";
                    row.setImageViewBitmap(R.id.diary_row_check, marks.computeIfAbsent(markKey,
                            k -> renderCheckCircle(isDone, isDose, ratio, tone, trackColor, onToneColor)));

                    Intent fillIn = new Intent().putExtra(EXTRA_ID, id);
                    row.setOnClickFillInIntent(R.id.diary_row_check, fillIn);
                    row.setOnClickFillInIntent(R.id.diary_row_root, fillIn);
                    row.setContentDescription(R.id.diary_row_check,
                            "count".equals(mode) ? "Adicionar 1 em " + name : isDose ? "Adicionar dose em " + name : (isDone ? "Desmarcar " : tracking ? "Registrar " : "Concluir ") + name);

                    listBuilder.addItem(i, row);
                }
                listBuilder.setHasStableIds(false);
                listBuilder.setViewTypeCount(1);
                views.setRemoteAdapter(R.id.diary_list, listBuilder.build());
                views.setTextViewText(R.id.diary_summary,
                        goalCount == 0 ? "Sem metas previstas" : doneCount == goalCount
                                ? "Tudo concluído hoje (" + doneCount + "/" + goalCount + ")"
                                : doneCount + " de " + goalCount + " feitos hoje");
                views.setImageViewBitmap(R.id.diary_progress_ring,
                        renderHeaderRing(doneCount, goalCount, trackColor, accentColor, textColor));
            }
            manager.updateAppWidget(component, views);
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }
}
