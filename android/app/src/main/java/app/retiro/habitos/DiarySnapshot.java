package app.retiro.habitos;

import android.content.Context;
import android.util.AtomicFile;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

/** Durable copy of the last validated diary. WebView can defer localStorage disk writes. */
final class DiarySnapshot {
    private DiarySnapshot() {}

    private static AtomicFile file(Context context) {
        return new AtomicFile(new File(context.getNoBackupFilesDir(), "diary.json"));
    }

    private static AtomicFile changes(Context context) {
        return new AtomicFile(new File(context.getNoBackupFilesDir(), "diary-changes.json"));
    }

    static synchronized String read(Context context) {
        return read(file(context));
    }

    static synchronized String readChanges(Context context) {
        return read(changes(context));
    }

    private static String read(AtomicFile snapshot) {
        if (!snapshot.getBaseFile().exists()) return "{}";
        try {
            return new String(snapshot.readFully(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            return null; // Never interpret an unreadable file as an empty diary.
        }
    }

    static synchronized boolean save(Context context, String json) {
        if (!write(file(context), json)) return false;
        // If interrupted here, the app replays the previous edits by logical clock.
        AtomicFile journal = changes(context);
        if (journal.getBaseFile().exists()) journal.delete();
        return !journal.getBaseFile().exists();
    }

    static synchronized boolean saveChanges(Context context, String json) {
        return file(context).getBaseFile().exists() && write(changes(context), json);
    }

    private static boolean write(AtomicFile snapshot, String json) {
        FileOutputStream output = null;
        try {
            output = snapshot.startWrite();
            output.write(json.getBytes(StandardCharsets.UTF_8));
            snapshot.finishWrite(output);
            return true;
        } catch (IOException e) {
            if (output != null) snapshot.failWrite(output);
            return false;
        }
    }

    static synchronized boolean isolate(Context context) {
        long time = System.currentTimeMillis();
        return preserve(file(context), time) && preserve(changes(context), time);
    }

    private static boolean preserve(AtomicFile snapshot, long time) {
        File original = snapshot.getBaseFile();
        File copy = new File(original.getParentFile(), original.getName() + ".invalid-" + time);
        return !original.exists() || (!copy.exists() && original.renameTo(copy));
    }
}
