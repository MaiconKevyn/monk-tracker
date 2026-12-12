package app.retiro.habitos;

import java.time.LocalDate;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class WidgetSchedule {
    private WidgetSchedule() {}

    static JSONObject forToday(String json) throws JSONException {
        return forDate(new JSONObject(json), LocalDate.now());
    }

    static JSONObject forDate(JSONObject snapshot, LocalDate date) throws JSONException {
        boolean useNext = snapshot.has("next") && snapshot.optString("from").compareTo(date.toString()) <= 0;
        JSONArray week = snapshot.optJSONArray(useNext ? "next" : "week");
        if (week == null) return snapshot;
        JSONObject cfg = week.getJSONObject(date.getDayOfWeek().getValue() % 7);
        String day = date.toString();
        if (cfg.optString("pausedUntil").compareTo(day) >= 0) return new JSONObject();
        JSONArray items = cfg.optJSONArray("items");
        if (items == null) return cfg;
        JSONArray active = new JSONArray();
        int total = 0, done = 0;
        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.getJSONObject(i);
            if (item.optString("pausedUntil").compareTo(day) >= 0) continue;
            active.put(item);
            if (!item.optBoolean("trackingOnly") && !item.has("weeklyGoal")) {
                total++;
                if (item.optBoolean("done")) done++;
            }
        }
        return new JSONObject().put("items",active).put("date",cfg.optString("date"))
                .put("totalCount",total).put("completed",done);
    }
}
