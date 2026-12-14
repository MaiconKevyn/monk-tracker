package app.retiro.habitos;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** One transaction covers the diary snapshots and the ordered taps still to import. */
final class WidgetStore {
    private WidgetStore() {}
    private static final String PROCESS = UUID.randomUUID().toString();

    private static synchronized SharedPreferences prefs(Context c) {
        SharedPreferences store = c.getSharedPreferences("widgets", Context.MODE_PRIVATE);
        if (store.contains("pending")) return store;
        SharedPreferences.Editor edit = store.edit();
        JSONArray pending = new JSONArray();
        // Preserve the import order used by older WebViews.
        for (String name : new String[]{"water", "quick", "diary", "rings"}) {
            SharedPreferences old = c.getSharedPreferences(name + "-widget", Context.MODE_PRIVATE);
            edit.putString(name, old.getString("snapshot", "{}"));
            try {
                JSONArray taps = new JSONArray(old.getString("pending", "[]"));
                for (int i = 0; i < taps.length(); i++) pending.put(taps.getJSONObject(i));
            } catch (JSONException e) { throw new IllegalStateException(e); }
        }
        if (!edit.putString("pending", pending.toString()).commit())
            throw new IllegalStateException("Falha ao migrar os widgets");
        return store;
    }

    static synchronized String pending(Context c) { return prefs(c).getString("pending", "[]"); }
    static String snapshot(Context c, String name) { return prefs(c).getString(name, "{}"); }

    static synchronized String recovery(Context c) { return prefs(c).getString("recovery", "{}"); }

    static synchronized boolean isolateWidgetData(Context c) {
        SharedPreferences store = prefs(c);
        String prefix = "invalid-" + System.currentTimeMillis();
        return store.edit().putString(prefix + "-pending", pending(c))
                .putString(prefix + "-recovery", recovery(c))
                .putString("pending", "[]").remove("recovery").remove("writer").commit();
    }

    static synchronized void confirmRecovery(Context c, String observed) {
        SharedPreferences store = prefs(c);
        // Activity recreation can reuse Chromium's in-memory storage. Only a new
        // process that actually read the records back can retire this backup.
        if (!PROCESS.equals(store.getString("writer", "")) && observed.equals(recovery(c))) {
            store.edit().remove("recovery").remove("writer").commit();
        }
    }

    static void publish(Context c, String diary, String water, String rings, String imported, String records) {
        synchronized (WidgetStore.class) {
            SharedPreferences store = prefs(c);
            if ("[]".equals(imported) && diary.equals(store.getString("diary", ""))
                    && water.equals(store.getString("water", "")) && rings.equals(store.getString("rings", ""))
                    && !store.contains("quick")) return;
            SharedPreferences.Editor edit = store.edit().putString("diary", diary)
                    .putString("water", water).putString("rings", rings).remove("quick");
            if (!"[]".equals(imported)) {
                try {
                    Set<String> known = new HashSet<>();
                    JSONArray accepted = new JSONArray(imported);
                    for (int i = 0; i < accepted.length(); i++) known.add(accepted.getString(i));
                    JSONArray taps = new JSONArray(pending(c)), remaining = new JSONArray();
                    for (int i = 0; i < taps.length(); i++) {
                        JSONObject tap = taps.getJSONObject(i);
                        if (!known.contains(tap.getString("key"))) remaining.put(tap);
                    }
                    JSONObject backup = new JSONObject(recovery(c));
                    JSONObject changes = new JSONObject(records);
                    for (java.util.Iterator<String> it = changes.keys(); it.hasNext();) {
                        String key = it.next();
                        backup.put(key, changes.getJSONObject(key));
                    }
                    edit.putString("pending", remaining.toString()).putString("recovery", backup.toString())
                            .putString("writer", PROCESS);
                } catch (JSONException e) { throw new IllegalStateException(e); }
            }
            if (!edit.commit()) throw new IllegalStateException("Falha ao atualizar os widgets");
        }
        refreshProgress(c);
    }

    static JSONObject today(Context c, String source) throws JSONException {
        // A pre-upgrade quick snapshot contains only the three visible rows.
        if ("quick".equals(source) && !prefs(c).contains("quick")) source = "diary";
        return WidgetSchedule.forToday(snapshot(c, source));
    }

    static double total(JSONObject item, JSONArray taps, String day, boolean sameDay) throws JSONException {
        double total = sameDay ? item.optDouble("total", 0) : 0;
        for (int i = 0; i < taps.length(); i++) {
            JSONObject tap = taps.getJSONObject(i);
            if (!day.equals(tap.optString("day")) || !item.getString("id").equals(tap.optString("id"))
                    || !item.getString("unit").equals(tap.optString("unit"))) continue;
            if (tap.optBoolean("uncheck")) total = 0;
            else if (tap.optBoolean("floor")) total = Math.max(total, tap.getDouble("amount"));
            else total += tap.getDouble("amount");
        }
        return Math.round(total * 1000) / 1000.0;
    }

    static boolean tap(Context c, String source, int slot, String expectedId) {
        return tap(c, source, slot, expectedId, null);
    }

    static boolean tap(Context c, String source, int slot, String expectedId, Uri quickAction) {
        try {
            synchronized (WidgetStore.class) {
                if (!append(c, source, slot, expectedId, quickAction)) return false;
            }
            refreshProgress(c);
            return true;
        } catch (JSONException e) { throw new IllegalStateException(e); }
    }

    private static boolean append(Context c, String source, int slot, String expectedId, Uri quickAction) throws JSONException {
        JSONObject cfg = today(c, "reminder".equals(source) ? "diary" : source);
        JSONObject item = cfg;
        if (!"water".equals(source)) {
            JSONArray items = cfg.optJSONArray("items");
            if (items == null) return false;
            if ("quick".equals(source)) item = slot >= 0 && slot < 3 ? items.optJSONObject(slot) : null;
            else {
                item = null;
                for (int i = 0; i < items.length(); i++) {
                    if (items.getJSONObject(i).optString("id").equals(expectedId)) { item = items.getJSONObject(i); break; }
                }
            }
        }
        if (item == null || expectedId == null || !expectedId.equals(item.optString("id"))) return false;
        JSONArray taps = new JSONArray(pending(c));
        String day = LocalDate.now().toString();
        double current = total(item, taps, day, day.equals(cfg.optString("date")));
        boolean dose = "water".equals(source) || "dose".equals(item.optString("mode"));
        double goal = item.getDouble("goal");
        boolean count = "count".equals(item.optString("mode"));
        boolean complete = "reminder".equals(source);
        if (complete && current >= goal) return false;
        boolean uncheck = !dose && !count && current >= goal;
        if ("quick".equals(source)) {
            // A stale "mark" must never undo a more recent tap or apply a changed dose.
            if (!QuickHabitWidget.actionUri(item, day, current >= goal).equals(quickAction)) return false;
            if (uncheck && !QuickHabitWidget.isBinary(item.optString("mode", "check"))) return false;
        } else if (uncheck && !"diary".equals(source)) return false;
        double amount = complete ? goal : dose ? item.getDouble("amount") : count ? 1 : goal;
        if (!complete && (dose || count) && current + amount > 1000000) return false;
        JSONObject entry = new JSONObject().put("day", day).put("id", expectedId).put("unit", item.getString("unit"))
                .put("key", (uncheck ? "uncheck/" : "voice/") + UUID.randomUUID() + "/" + day)
                .put("amount", uncheck ? 0 : amount);
        if (uncheck) entry.put("uncheck", true);
        else if (complete || (!dose && !count)) entry.put("floor", true);
        taps.put(entry);
        return prefs(c).edit().putString("pending", taps.toString()).commit();
    }

    static void refreshProgress(Context c) {
        ReminderReceiver.reconcile(c);
        WaterWidget.refresh(c);
        QuickHabitWidget.refresh(c);
        DiaryWidget.refresh(c);
        HabitRingsWidget.refresh(c);
    }
}
