package app.retiro.habitos;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Color;
import android.widget.RemoteViews;

final class WidgetTheme {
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

    static synchronized boolean save(Context c, String style, String mode, boolean dark,
                                  String surface, String accent, String ink) {
        SharedPreferences saved = prefs(c);
        if (style != null && mode != null && accent != null && style.equals(saved.getString("style", "")) && mode.equals(saved.getString("mode", ""))
                && dark == saved.getBoolean("dark", !dark) && accent.equals(saved.getString("accent", ""))) return false;
        saved.edit()
                .putString("style", style != null ? style : "pixel")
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
        String style = p.getString("style", "pixel");
        String mode = p.getString("mode", "system");
        boolean dark;
        if ("monk".equals(style)) {
            dark = true;
        } else if ("dark".equals(mode)) {
            dark = true;
        } else if ("light".equals(mode)) {
            dark = false;
        } else {
            dark = isSystemDark(c);
        }
        WidgetTheme base = palette(style, dark);
        String savedAccent = p.getString("accent", "");
        boolean savedDark = p.getBoolean("dark", dark);
        if (savedDark == dark && savedAccent.matches("#[0-9a-fA-F]{6}")) {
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
                            0xFFE2DDD2, 0xFF2F7CF6, 0xFFFFFFFF, 0xFF13151A, 0xFF6C6A63);

            case "glass":
                return dark
                        ? new WidgetTheme(style, true,
                            0xE30B1320, 0xCC162438, 0xCC163244, 0xFF19283D,
                            0xFF23364E, 0xFF6EC4FF, 0xFF061423, 0xFFEEF5FF, 0xFF99AEC8)
                        : new WidgetTheme(style, false,
                            0xEBEDF4FC, 0xEBFFFFFF, 0xEBE1F0FC, 0xFFDCE8F5,
                            0xFFD3E1EE, 0xFF1D74D8, 0xFFFFFFFF, 0xFF132033, 0xFF4B5F7A);

            case "prism":
                return dark
                        ? new WidgetTheme(style, true,
                            0xFF111116, 0xFF1B1B22, 0xFF28223A, 0xFF292831,
                            0xFF34333C, 0xFFAC94FF, 0xFF111116, 0xFFF4F2F8, 0xFFB4B1BD)
                        : new WidgetTheme(style, false,
                            0xFFF6F5F8, 0xFFFFFFFF, 0xFFEAE3FA, 0xFFEEECF3,
                            0xFFDBD8E1, 0xFF6444BD, 0xFFFFFFFF, 0xFF24222A, 0xFF625F6C);

            case "monk":
                return new WidgetTheme(style, true,
                        0xFF080D18, 0xFF111A2C, 0xFF123034, 0xFF17253A,
                        0xFF21324B, 0xFF56F0C8, 0xFF07191F, 0xFFF2F7FF, 0xFF8D9FB8);

            case "kintsugi":
                return dark
                        ? new WidgetTheme(style, true,
                            0xFF141210, 0xFF1E1B17, 0xFF33291A, 0xFF2A241D,
                            0xFF3A3229, 0xFFEAB958, 0xFF1C150C, 0xFFF3ECE0, 0xFFB0A595)
                        : new WidgetTheme(style, false,
                            0xFFF7F2E8, 0xFFFFFDF8, 0xFFEEE2C8, 0xFFF1E8D6,
                            0xFFDDD2BF, 0xFF9C6A15, 0xFFFFFBF2, 0xFF231E1A, 0xFF6C6257);

            case "brisa":
                return dark
                        ? new WidgetTheme(style, true,
                            0xFF17211C, 0xFF1F2B24, 0xFF2A3E2F, 0xFF2C3E30,
                            0xFF37483C, 0xFFB6D5B5, 0xFF1B2E20, 0xFFE8EFE4, 0xFFAFBDAF)
                        : new WidgetTheme(style, false,
                            0xFFF7F8F2, 0xFFFFFFFA, 0xFFDFEBDC, 0xFFE9EFE3,
                            0xFFD7DED1, 0xFF3B664C, 0xFFFCFFF8, 0xFF26392E, 0xFF59665C);

            case "orbit":
                return dark
                        ? new WidgetTheme(style, true,
                            0xFF101B24, 0xFF192B37, 0xFF223C4B, 0xFF23383E,
                            0xFF304450, 0xFFADDDF4, 0xFF112634, 0xFFE4EEEF, 0xFFA9BCBE)
                        : new WidgetTheme(style, false,
                            0xFFF2F5F5, 0xFFFBFCFC, 0xFFDBE9EB, 0xFFE4EEEF,
                            0xFFCED9DA, 0xFF265E69, 0xFFF1F8F8, 0xFF1E3037, 0xFF51666E);

            case "pixel":
            default:
                return dark
                        ? new WidgetTheme("pixel", true,
                            0xFF191B2C, 0xFF242639, 0xFF38324C, 0xFF353249,
                            0xFF454357, 0xFFFFC397, 0xFF241D2E, 0xFFF5ECDC, 0xFFBCB3C5)
                        : new WidgetTheme("pixel", false,
                            0xFFF6F1E4, 0xFFFFFCF3, 0xFFFAE8CC, 0xFFE9E3EB,
                            0xFFCEC3AE, 0xFF8E432A, 0xFFFFFCF3, 0xFF292438, 0xFF675D63);
        }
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
