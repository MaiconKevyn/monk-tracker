package app.retiro.habitos;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;

/** Bound incoming files and the optional compressed WebView copy independently. */
final class DiaryFiles {
    static final int MAX_IMPORT = 16 * 1024 * 1024;
    // A merged diary can be larger than either source.
    private static final int MAX_EXPANDED = 2 * MAX_IMPORT;

    private DiaryFiles() {}

    static final class TooLarge extends IOException {}

    static String read(InputStream in, int limit) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[16384];
        int count;
        while ((count = in.read(buffer)) != -1) {
            if (count > limit - out.size()) throw new TooLarge();
            out.write(buffer, 0, count);
        }
        return out.toString("UTF-8");
    }

    static String pack(String json) {
        if (json == null || json.length() > MAX_EXPANDED) return null;
        byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > MAX_EXPANDED) return null;
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (GZIPOutputStream gzip = new GZIPOutputStream(out)) {
            gzip.write(bytes);
        } catch (IOException e) {
            return null;
        }
        return Base64.getEncoder().encodeToString(out.toByteArray());
    }

    static String unpack(String encoded) {
        if (encoded == null) return null;
        try (GZIPInputStream gzip = new GZIPInputStream(
                new ByteArrayInputStream(Base64.getDecoder().decode(encoded)))) {
            return read(gzip, MAX_EXPANDED);
        } catch (IOException | IllegalArgumentException e) {
            return null;
        }
    }
}
