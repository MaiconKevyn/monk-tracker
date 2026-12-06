package app.retiro.habitos;

import java.time.LocalDate;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class WidgetSchedule {
    private WidgetSchedule() {}

    static JSONObject forToday(String json) throws JSONException {
        JSONObject snapshot = new JSONObject(json);
        JSONArray week = snapshot.optJSONArray("week");
        if (week == null) return snapshot;
        return week.getJSONObject(LocalDate.now().getDayOfWeek().getValue() % 7);
    }
}
