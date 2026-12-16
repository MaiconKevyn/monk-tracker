package app.retiro.habitos;

import android.os.SystemClock;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import com.google.android.play.core.appupdate.testing.FakeAppUpdateManager;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class PlayUpdatesTest {
    private FakeAppUpdateManager fake;
    private PlayUpdates updates;
    private final AtomicReference<String> result = new AtomicReference<>();

    private void await(String expected) {
        long end = SystemClock.elapsedRealtime() + 5000;
        while (!expected.equals(result.get()) && SystemClock.elapsedRealtime() < end) SystemClock.sleep(30);
        assertEquals(expected, result.get());
    }

    @Test public void downloadRequiresConsentAndRestartRequiresASecondTap() {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            scenario.onActivity(activity -> {
                fake = new FakeAppUpdateManager(activity);
                updates = new PlayUpdates(activity, fake, (status, version) -> result.set(status));
                fake.setUpdateNotAvailable();
                updates.check(false);
            });
            await("current");
            scenario.onActivity(activity -> {
                fake.setUpdateAvailable(BuildConfig.VERSION_CODE + 1);
                updates.check(false);
            });
            await("available");
            scenario.onActivity(activity -> {
                assertFalse(fake.isConfirmationDialogVisible());
                updates.check(true);
            });
            androidx.test.platform.app.InstrumentationRegistry.getInstrumentation().waitForIdleSync();
            scenario.onActivity(activity -> {
                assertTrue(fake.isConfirmationDialogVisible());
                fake.userAcceptsUpdate();
                fake.downloadStarts();
            });
            await("downloading");
            scenario.onActivity(activity -> fake.downloadCompletes());
            await("ready");
            scenario.onActivity(activity -> {
                assertFalse(fake.isInstallSplashScreenVisible());
                result.set(null);
                updates.check(false);
            });
            await("ready");
            scenario.onActivity(activity -> updates.install());
            await("installing");
            scenario.onActivity(activity -> {
                assertTrue(fake.isInstallSplashScreenVisible());
                fake.installCompletes();
                updates.close();
            });
        }
    }
}
