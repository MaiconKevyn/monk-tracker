package app.retiro.habitos;

import android.app.Activity;
import com.google.android.play.core.appupdate.AppUpdateInfo;
import com.google.android.play.core.appupdate.AppUpdateManager;
import com.google.android.play.core.appupdate.AppUpdateOptions;
import com.google.android.play.core.install.InstallStateUpdatedListener;
import com.google.android.play.core.install.model.AppUpdateType;
import com.google.android.play.core.install.model.InstallStatus;
import com.google.android.play.core.install.model.UpdateAvailability;
import java.util.function.BiConsumer;

final class PlayUpdates {
    private final AppUpdateManager manager;
    private final Activity activity;
    private final BiConsumer<String,String> report;
    private final InstallStateUpdatedListener listener;
    private int version, generation;
    private boolean closed;

    PlayUpdates(Activity activity, AppUpdateManager manager, BiConsumer<String,String> report) {
        this.activity = activity;
        this.manager = manager;
        this.report = report;
        listener = state -> {
            if (status(state.installStatus())) generation++;
        };
        manager.registerListener(listener);
    }

    void close() {
        closed = true;
        manager.unregisterListener(listener);
    }

    private void show(String state) {
        if (!closed) report.accept(state, Integer.toString(version));
    }

    private boolean status(int status) {
        switch (status) {
            case InstallStatus.DOWNLOADED: show("ready"); break;
            case InstallStatus.PENDING:
            case InstallStatus.DOWNLOADING: show("downloading"); break;
            case InstallStatus.INSTALLING: show("installing"); break;
            case InstallStatus.FAILED: show("error"); break;
            case InstallStatus.CANCELED: show("cancelled"); break;
            case InstallStatus.INSTALLED: show("current"); break;
            default: return false;
        }
        return true;
    }

    // Refresh on resume and obtain a fresh, single-use Play intent for each tap.
    void check(boolean start) {
        int request = ++generation;
        manager.getAppUpdateInfo().addOnCompleteListener(task -> {
            if (closed || request != generation) return;
            if (!task.isSuccessful()) { show("error"); return; }
            AppUpdateInfo info = task.getResult();
            version = info.availableVersionCode();
            if (info.installStatus() == InstallStatus.DOWNLOADED ||
                info.installStatus() == InstallStatus.DOWNLOADING ||
                info.installStatus() == InstallStatus.INSTALLING ||
                info.installStatus() == InstallStatus.PENDING) {
                status(info.installStatus());
                return;
            }
            if (info.updateAvailability() != UpdateAvailability.UPDATE_AVAILABLE) {
                show(info.updateAvailability() == UpdateAvailability.UPDATE_NOT_AVAILABLE ? "current" : "error");
                return;
            }
            if (!info.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE)) { show("store"); return; }
            if (!start || !activity.hasWindowFocus()) { show("available"); return; }
            manager.startUpdateFlow(info, activity, AppUpdateOptions.newBuilder(AppUpdateType.FLEXIBLE).build())
                .addOnCompleteListener(flow -> {
                    if (closed || request != generation) return;
                    if (!flow.isSuccessful()) { show("error"); return; }
                    if (flow.getResult() == Activity.RESULT_OK) check(false);
                    else show(flow.getResult() == Activity.RESULT_CANCELED ? "cancelled" : "error");
                });
        });
    }

    void install() {
        generation++;
        show("installing");
        manager.completeUpdate().addOnFailureListener(error -> show("error"));
    }
}
