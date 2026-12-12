package app.retiro.habitos;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** One inexact local alarm for the next group of habits, independent of WebView and network. */
public final class ReminderReceiver extends BroadcastReceiver {
    private static final String CHANNEL = "habit-reminders";
    private static final String FIRE = "monk.fire", COMPLETE = "monk.complete", LATER = "monk.later";
    private static final int FLAGS = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

    private static PendingIntent action(Context c, String action, String id, String day) {
        Intent intent = new Intent(c, ReminderReceiver.class).setAction(action)
                .setData(Uri.fromParts("monk", id + "/" + day, null))
                .putExtra("id", id).putExtra("day", day);
        return PendingIntent.getBroadcast(c, 0, intent, FLAGS);
    }

    private static SharedPreferences ledger(Context c) {
        return c.getSharedPreferences("reminders", Context.MODE_PRIVATE);
    }

    static String metrics(Context c, String id) {
        SharedPreferences prefs = ledger(c);
        return prefs.getInt("completed." + id,0) + "," + prefs.getInt("snoozed." + id,0);
    }

    private static void count(Context c, String key) {
        SharedPreferences prefs = ledger(c);
        prefs.edit().putInt(key,prefs.getInt(key,0) + 1).apply();
    }

    static boolean allowed(Context c) {
        NotificationManager manager = c.getSystemService(NotificationManager.class);
        NotificationChannel channel = manager.getNotificationChannel(CHANNEL);
        return (channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE)
                && (Build.VERSION.SDK_INT < 33 || c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED) && manager.areNotificationsEnabled();
    }

    @Override public void onReceive(Context c, Intent intent) {
        String id = intent.getStringExtra("id");
        String day = intent.getStringExtra("day");
        String task = intent.getAction();
        if (id != null && !id.isEmpty() && LocalDate.now().toString().equals(day)
                && day.equals(ledger(c).getString("shown." + id, ""))) {
            c.getSystemService(NotificationManager.class).cancel(id, 1);
            if (COMPLETE.equals(task)) {
                if (WidgetStore.tap(c, "reminder", -1, id))
                    count(c,"completed." + id);
            } else if (LATER.equals(task)) {
                ledger(c).edit().putLong("later." + id, System.currentTimeMillis() + 600000L).apply();
                count(c,"snoozed." + id);
            }
        }
        reconcile(c, FIRE.equals(task));
    }

    static void reconcile(Context c) { reconcile(c, false); }

    // Include taps waiting for WebView import. Count each date only once.
    private static LocalDate weekCompleteThrough(JSONObject item, String saved, JSONArray taps, LocalDate today)
            throws JSONException {
        LocalDate end = LocalDate.parse(item.getString("weekEnd"));
        while (end.isBefore(today)) end = end.plusWeeks(1);
        int completed = end.toString().equals(item.getString("weekEnd")) ? item.optInt("weeklyDone") : 0;
        for (LocalDate date = end.minusDays(6); !date.isAfter(today); date = date.plusDays(1)) {
            String day = date.toString();
            if (day.compareTo(saved) < 0) continue;
            boolean base = saved.equals(day);
            if (base && item.optBoolean("done")) completed--;
            if (WidgetStore.total(item,taps,day,base) >= item.getDouble("goal")) completed++;
        }
        return completed >= item.getInt("weeklyGoal") ? end : today.minusDays(1);
    }

    private static synchronized void reconcile(Context c, boolean fire) {
        SharedPreferences prefs = ledger(c);
        String raw = WidgetStore.snapshot(c, "diary");
        Set<String> prior = prefs.getStringSet("active", new HashSet<>());
        if (prior.isEmpty() && !raw.contains("\"reminder\"")) return;
        NotificationManager notifications = c.getSystemService(NotificationManager.class);
        AlarmManager alarms = c.getSystemService(AlarmManager.class);
        PendingIntent alarm = action(c, FIRE, "", "");
        long next = Long.MAX_VALUE;
        long now = System.currentTimeMillis();
        LocalDate today = LocalDate.now();
        String day = today.toString();
        Set<String> active = new HashSet<>(), pendingToday = new HashSet<>();
        boolean permitted = allowed(c);
        try {
            JSONObject diary = new JSONObject(raw);
            JSONArray taps = new JSONArray(WidgetStore.pending(c));
            boolean useNext = diary.has("next") && diary.optString("from").compareTo(day) <= 0;
            JSONArray week = diary.optJSONArray(useNext ? "next" : "week");
            if (week == null) return;
            // Scan definitions, including paused days, so the first day back is scheduled.
            for (int w = 0; w < week.length(); w++) {
                JSONObject cfg = week.getJSONObject(w);
                JSONArray items = cfg.getJSONArray("items");
                for (int j = 0; j < items.length(); j++) {
                    JSONObject item = items.getJSONObject(j);
                    String at = item.optString("reminder"), id = item.getString("id");
                    if (!at.matches("([01][0-9]|2[0-3]):[0-5][0-9]")) continue;
                    active.add(id);
                    if (!permitted) continue;
                    LocalDate start = today;
                    String until = item.optString("pausedUntil");
                    if (until.compareTo(day) >= 0) start = LocalDate.parse(until).plusDays(1);
                    if (item.has("weeklyGoal")) {
                        LocalDate through = weekCompleteThrough(item,cfg.optString("date"),taps,today);
                        if (!through.isBefore(start)) start = through.plusDays(1);
                    }
                    LocalDate target = start.plusDays((w - start.getDayOfWeek().getValue() + 7) % 7);
                    LocalTime time = LocalTime.parse(at);
                    long when = target.atTime(time).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
                    if (target.equals(today)) {
                        boolean done = WidgetStore.total(item,taps,day,day.equals(cfg.optString("date"))) >= item.getDouble("goal");
                        boolean sent = day.equals(prefs.getString("shown." + id, ""));
                        long later = sent ? prefs.getLong("later." + id, 0) : 0;
                        if (!done) pendingToday.add(id);
                        if (done || (sent && later == 0)) when = 0;
                        else if (later > 0) when = later;
                        if (when > 0 && when <= now && now - when < 3600000L &&
                                (fire || prefs.getLong("next",0) == when)) {
                            if (notify(c,item,day)) {
                                prefs.edit().putString("shown." + id,day).remove("later." + id)
                                        .putInt("shown",prefs.getInt("shown",0) + 1).apply();
                            }
                        }
                        if (when <= now) when = target.plusWeeks(1).atTime(time)
                                .atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
                    }
                    next = Math.min(next,when);
                }
            }
        } catch (JSONException | java.time.DateTimeException e) { return; }
        for (String id : prior) {
            if (pendingToday.contains(id) && day.equals(prefs.getString("shown." + id,""))) continue;
            notifications.cancel(id,1);
            prefs.edit().remove("later." + id).apply();
        }
        prefs.edit().putStringSet("active",active).putLong("next",next).apply();
        if (next == Long.MAX_VALUE) alarms.cancel(alarm);
        else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,next,alarm);
    }

    private static boolean notify(Context c, JSONObject item, String day) throws JSONException {
        if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) return false;
        String id = item.getString("id");
        NotificationManager manager = c.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(CHANNEL,"Hábitos",NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent open = PendingIntent.getActivity(c, 103, new Intent(c,MainActivity.class), FLAGS);
        Notification.Builder builder = new Notification.Builder(c,CHANNEL).setSmallIcon(R.drawable.ic_reminder)
                .setContentTitle(item.getString("name")).setContentText("Lembrete do diário")
                .setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true).setContentIntent(open)
                .setTimeoutAfter(Math.max(1, LocalDate.now().plusDays(1).atStartOfDay(ZoneId.systemDefault())
                        .toInstant().toEpochMilli() - System.currentTimeMillis()))
                .addAction(new Notification.Action.Builder(null,"Concluir",action(c,COMPLETE,id,day)).build())
                .addAction(new Notification.Action.Builder(null,"Adiar 10 min",action(c,LATER,id,day)).build());
        manager.notify(id,1,builder.build());
        return true;
    }
}
