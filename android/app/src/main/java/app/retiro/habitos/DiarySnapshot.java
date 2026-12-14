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

    static synchronized String read(Context context) {
        AtomicFile snapshot = file(context);
        if (!snapshot.getBaseFile().exists()) return "{}";
        try {
            return new String(snapshot.readFully(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            return null; // Never interpret an unreadable file as an empty diary.
        }
    }

    static synchronized boolean save(Context context, String json) {
        AtomicFile snapshot = file(context);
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
        File original = file(context).getBaseFile();
        return !original.exists() || original.renameTo(new File(context.getNoBackupFilesDir(),
                "diary-invalid-" + System.currentTimeMillis() + ".json"));
    }
}
