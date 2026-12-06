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
        JSONArray week = snapshot.optJSONArray("week");
        if (week == null) return snapshot;
        return week.getJSONObject(date.getDayOfWeek().getValue() % 7);
    }
}
