package app.retiro.habitos;

import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.webkit.WebViewRenderProcess;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Predicate;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class RendererRecoveryTest {
    private static WebView page(MainActivity activity) {
        ViewGroup content = activity.findViewById(android.R.id.content);
        View child = ((ViewGroup) content.getChildAt(0)).getChildAt(0);
        return child instanceof WebView ? (WebView) child : null;
    }

    private static void await(ActivityScenario<MainActivity> scenario,
                              String description, Predicate<MainActivity> ready) {
        long deadline = SystemClock.elapsedRealtime() + 15000;
        AtomicBoolean match = new AtomicBoolean();
        do {
            scenario.onActivity(activity -> match.set(ready.test(activity)));
            if (match.get()) return;
            SystemClock.sleep(100);
        } while (SystemClock.elapsedRealtime() < deadline);
        fail(description);
    }

    private static void awaitDiary(ActivityScenario<MainActivity> scenario) {
        await(scenario, "Diary did not load", activity -> {
            WebView view = page(activity);
            return view != null && view.getProgress() == 100 && view.getUrl() != null
                    && view.getUrl().endsWith("/index.html") && view.getWebViewRenderProcess() != null;
        });
    }

    @Test public void losingTheRendererRequiresExplicitRecoveryAndSupportsAnotherLoss() {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            awaitDiary(scenario);
            for (int attempt = 0; attempt < 2; attempt++) {
                scenario.onActivity(activity -> {
                    WebViewRenderProcess renderer = page(activity).getWebViewRenderProcess();
                    assertNotNull(renderer);
                    assertTrue(renderer.terminate());
                });
                await(scenario, "No recovery action", activity ->
                        page(activity) == null && activity.findViewById(R.id.recovery_action) != null);
                scenario.recreate();
                scenario.onActivity(activity -> {
                    assertNull(page(activity));
                    View action = activity.findViewById(R.id.recovery_action);
                    assertTrue(action.isShown());
                    assertTrue(action.performClick());
                });
                awaitDiary(scenario);
            }
        }
    }
}
