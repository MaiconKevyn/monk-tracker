package app.retiro.habitos;

import android.animation.ArgbEvaluator;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Color;
import android.widget.RemoteViews;

final class WidgetTheme {
    private static final ArgbEvaluator TINT_BLEND = new ArgbEvaluator();

    final String style;
    final boolean dark;
    final int bg;
    final int card;
    final int cardDone;
    final int pill;
    final int track;
    final int accent;
    final int onAccent;
    final int ink;
    final int muted;

    private WidgetTheme(String style, boolean dark, int bg, int card, int cardDone, int pill,
                        int track, int accent, int onAccent, int ink, int muted) {
        this.style = style;
        this.dark = dark;
        this.bg = bg;
        this.card = card;
        this.cardDone = cardDone;
        this.pill = pill;
        this.track = track;
        this.accent = accent;
        this.onAccent = onAccent;
        this.ink = ink;
        this.muted = muted;
    }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("widget-theme", 0);
    }

    private static String supportedStyle(String style) {
        return "studio".equals(style) || "glass".equals(style) ? style : "prism";
    }

    static synchronized boolean save(Context c, String style, String mode, boolean dark,
                                  String surface, String accent, String ink) {
        style = supportedStyle(style);
        SharedPreferences saved = prefs(c);
        if (mode != null && accent != null && style.equals(saved.getString("style", "")) && mode.equals(saved.getString("mode", ""))
                && dark == saved.getBoolean("dark", !dark) && accent.equals(saved.getString("accent", ""))) return false;
        saved.edit()
                .putString("style", style)
                .putString("mode", mode != null ? mode : "system")
                .putBoolean("dark", dark)
                .putString("surface", surface != null ? surface : "")
                .putString("accent", accent != null ? accent : "")
                .putString("ink", ink != null ? ink : "")
                .apply();
        return true;
    }

    static boolean isSystemDark(Context c) {
        int ui = c.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return ui == Configuration.UI_MODE_NIGHT_YES;
    }

    private static int contrastOn(int color) {
        double luma = (0.299 * Color.red(color) + 0.587 * Color.green(color) + 0.114 * Color.blue(color)) / 255.0;
        return luma > 0.62 ? 0xFF0E1622 : 0xFFFFFFFF;
    }

    static WidgetTheme current(Context c) {
        SharedPreferences p = prefs(c);
        String savedStyle = p.getString("style", "prism");
        String style = supportedStyle(savedStyle);
        String mode = p.getString("mode", "system");
        boolean dark;
        if ("dark".equals(mode)) {
            dark = true;
        } else if ("light".equals(mode)) {
            dark = false;
        } else {
            dark = isSystemDark(c);
        }
        WidgetTheme base = palette(style, dark);
        String savedAccent = p.getString("accent", "");
        boolean savedDark = p.getBoolean("dark", dark);
        if (style.equals(savedStyle) && savedDark == dark && savedAccent.matches("#[0-9a-fA-F]{6}")) {
            int customAccent = Color.parseColor(savedAccent);
            if (customAccent != base.accent) {
                return new WidgetTheme(base.style, base.dark, base.bg, base.card, base.cardDone,
                        base.pill, base.track, customAccent, contrastOn(customAccent), base.ink, base.muted);
            }
        }
        return base;
    }

    private static WidgetTheme palette(String style, boolean dark) {
        switch (style) {
            case "studio":
                return dark
                        ? new WidgetTheme(style, true,
                            0xFF121318, 0xFF1B1D25, 0xFF23293A, 0xFF232631,
                            0xFF2D3140, 0xFF5BA4FF, 0xFF111318, 0xFFF4F2EC, 0xFF9E9CA6)
                        : new WidgetTheme(style, false,
                            0xFFF3F0E8, 0xFFFAF8F3, 0xFFE6EEFC, 0xFFEEEAE1,
                            0xFFE2DDD2, 0xFF2F7CF6, 0xFF07101B, 0xFF13151A, 0xFF6C6A63);

            case "glass":
                return dark
                        ? new WidgetTheme(style, true,
                            0xE30B1320, 0xCC162438, 0xCC163244, 0xFF19283D,
                            0xFF23364E, 0xFF6EC4FF, 0xFF061423, 0xFFEEF5FF, 0xFF99AEC8)
                        : new WidgetTheme(style, false,
                            0xEBEDF4FC, 0xEBFFFFFF, 0xEBE1F0FC, 0xFFDCE8F5,
                            0xFFD3E1EE, 0xFF1D74D8, 0xFFFFFFFF, 0xFF132033, 0xFF4B5F7A);

            default:
                return dark
                        ? new WidgetTheme(style, true,
                            0xFF111116, 0xFF1B1B22, 0xFF28223A, 0xFF292831,
                            0xFF34333C, 0xFFAC94FF, 0xFF111116, 0xFFF4F2F8, 0xFFB4B1BD)
                        : new WidgetTheme(style, false,
                            0xFFF6F5F8, 0xFFFFFFFF, 0xFFEAE3FA, 0xFFEEECF3,
                            0xFFDBD8E1, 0xFF6444BD, 0xFFFFFFFF, 0xFF24222A, 0xFF625F6C);
        }
    }

    // Retain the chosen accent unless the filled and empty parts look too similar.
    int progressTint() {
        return accentAgainst(track, 3f);
    }

    int actionText(int surface) {
        return accentAgainst(surface, 4.5f);
    }

    private int accentAgainst(int surface, float minimum) {
        float background = Color.luminance(surface) + 0.05f;
        int tint = accent;
        for (int step = 1; step <= 10; step++) {
            float foreground = Color.luminance(tint) + 0.05f;
            if (Math.max(background, foreground) >= minimum * Math.min(background, foreground)) return tint;
            tint = (int) TINT_BLEND.evaluate(step / 10f, accent, ink);
        }
        return ink;
    }

    static void tintBg(RemoteViews views, int viewId, int color) {
        views.setColorStateList(viewId, "setBackgroundTintList", ColorStateList.valueOf(color));
    }

    static void tintIcon(RemoteViews views, int viewId, int color) {
        views.setColorStateList(viewId, "setImageTintList", ColorStateList.valueOf(color));
    }

    static int blendAlpha(int color, int alpha) {
        return Color.argb(alpha, Color.red(color), Color.green(color), Color.blue(color));
    }
}
