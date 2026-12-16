# Monk Habit Tracker

Monk is a personal habit tracker for Android and macOS. Set goals for your habits, choose the weekdays that work for you, and check in as you go. Your diary works offline. The two devices sync through a personal encrypted Supabase diary or over your Wi-Fi, and optional voice logging lets you record several habits in one sentence.

The interface is in Brazilian Portuguese. The labels below match what you’ll see in the app.

## App updates

Play builds check Google Play when opened or brought back to the foreground. Tap **Atualizar agora** to approve a background download, then **Reiniciar e atualizar** when ready. **Mais tarde** hides the same notice for a day. **Ajustes → Verificar atualizações** bypasses that delay. When a flexible update is unavailable, use **Abrir Play Store**.

The GitHub APK and macOS builds check the latest public GitHub release at startup and at most once per hour on return. They open the project release page for manual installation. Keep the original distribution channel to preserve Android signing compatibility. No diary data is sent with update checks.

## A day with Monk

- **Reading and walking.** Set a goal, such as 10 pages or a 30-minute walk. Tap anywhere on the habit card when you reach it. Tap again to undo the check. Select a date in the weekly calendar to review or update that day. The selected perfect-day icon marks each day you met all its goals. With a day focused in the weekly calendar, use ← and → for one day, ↑ and ↓ for one week, or Home and End for the first and last available days of that week. Moving through dates never changes a habit or selects a future day.
- **Water.** Tap the water card in the diary or on the **Monk · Água** Android home-screen widget. The widget shows the serving size and progress toward your goal. Taller layouts also show the habit name. At the default 500 ml per tap, six taps meet a 3 L goal. You can change the serving size under **Diário → Rotina** or choose **Corrigir total** below the cards to correct it. The widget saves each tap while the diary is closed and the app picks it up the next time you open it.
- **Voice & quick widgets.** Tap the microphone beside the daily habits on Android or Mac, the **Monk · Microfone rápido** widget, or the **Monk · Voz e Hábitos** home-screen panel and say *“Bebi 500 ml de água, fui à academia e li dez páginas.”* Monk adds the water, checks off the goals, shows the recognized transcript, and lets you **Desfazer** cleanly. The Android panel shows the first three habits. Tap to complete a check, mark an **Evitar no dia** goal or log an occurrence, then tap **Desfazer** to undo it. Servings and counts keep adding on each tap. A completed numerical target opens the diary for correction.
- **Weekly rings.** On Android, **Anéis da semana** shows up to four habits. The header counts daily goals through today. Each ring shows progress toward its own weekly total. A taller widget gives each habit a separate card with its full name when space allows.

On Android and Mac, open **Diário → Adicionar** to create a habit, choose a suggestion, or set a custom goal. Choose a **Período do dia** (*Manhã*, *Tarde*, *Noite*, or *Qualquer hora*) to group and filter your daily routine. Open **Ícone, emoji e cor** to pick an emoji or 2-letter monogram, browse 52 symbols and 18 colors (which also tint completion effects), or leave either on automatic. Type a name in **Buscar ícone** to narrow the gallery. The diary, statistics, and Android widgets use your choices. Paired devices share them across themes. Use **Rotina** in the diary to change a goal, edit a serving size, or archive a habit. In the habit editor, **Frequência → Escolher dias** sets the weekdays the habit is due. Choose **Frequência → Apenas registrar (sem meta)** to mark the dates when something happens. Tap again to undo. These dates appear in history and do not affect goals, completion rates, or streaks. Existing habits default to every day. Drag a habit by its icon in **Diário** or **Estatísticas** (Hoje, Semana or Geral). You can also briefly hold the card and drag vertically to reorder it. To open the full habit editor, hold the card, drag to the right and release when **Solte para editar** appears. Both screens share the saved order. The diary keeps its period groups and its optional completed-last grouping. The arrows in **Editar rotina** (called **Rotina** in Prisma) also change this order. The diary and the three quick widget slots follow this order. Previous days keep their original schedule and goals. Planned rest days are excluded from completion rates and preserve streaks. The navigation has three destinations on both platforms: **Diário**, **Estatísticas**, and **Ajustes**. Open **Ajustes** for **Aparência**, **Sons e efeitos**, **Meu espaço** and pairing. **Meu espaço** previews your greeting and personal mantra before saving. It also sets the perfect-day icon and Sunday/Monday week start. You can reach sound, effects and supported Android widgets directly from settings or through **Aparência**. These preferences apply immediately on this device. The installed version appears at the bottom of **Ajustes**, even when offline.

In **Diário**, use the period bar to focus on part of your day. **Livre** includes habits without a fixed period. **Todos** brings back all groups. Each group shows completed daily goals. Use **Rotina** (⌘K on Mac, Ctrl+K with a hardware keyboard) to look up a habit once you have at least six active or archived habits. Search ignores accents. Press Enter with one active result to edit it. Clear the search to reorder the entire routine.

**Estatísticas** has four views. **Hoje** shows current progress. Tap the circle to check or undo, the plus to add a serving or the pencil to correct a counter. These actions always apply to today, even when the diary is showing another date. **Semana** compares equivalent days of an ongoing week and full weeks in the past. Expand a habit to mark or undo a specific date, or use **Editar** to change the daily total. Rest days, inactive days and future dates are read-only. **Compacto** in the weekly view is saved on this device independently of the diary layout. **Mês** opens a monthly calendar. Select an active date to correct a total or confirm a check without leaving the month. With a keyboard, Tab moves between calendars, arrow keys move between available dates and Home or End selects the first or last available day of the week. Choose **Abrir Diário** to open the full day instead and use **Voltar ao mês** to return. This preference stays on the device. **Geral** shows lifetime totals, streaks, and a 12-week calendar for each habit. Tap a week on the map to read the seven dates and their status. With a keyboard, Tab to a map and press Enter to open the current week. Use the left and right arrows to change weeks and Escape to return to the map. Viewing a week leaves the diary unchanged. Choose **Consultar mês** to revisit earlier months. Under **Aparência**, each device can use **Prisma**, **Glass**, or **Studio** in light or dark mode, customize the app accent color, pick an independent sound pack, switch between **Lista**, **Grade**, and **Compacto** in any theme, and optionally move completed habits to the bottom. Tap a daily goal to check it off, or use the plus and minus buttons to adjust water and other counters.

## Add a habit quickly

On today's diary, tap **+** or use **⌘N** on Mac or **Ctrl+N** with an Android keyboard. With the name empty, the suggestions show their goals and add a habit in one tap. Type a custom goal such as *Ler 25 páginas*, *Caminhar 5.000 passos* or *Estudar 1h30* (90 min). Check the preview, choose how to log progress, and press Enter to add. Clear the field to see suggestions again. For a custom unit or a local reminder use **Mais opções**.

## Counting, pauses, and local reminders

- **Adicionar** interprets a quantity such as *Ler 10 páginas*. Choose **Somar páginas** for partial and extra amounts or **Marcar como feito** for a single check. Existing habits keep their entry mode. Tap the water total to correct it. Tap the rest of the card to add a dose. Liters and milliliters convert together, including previous corrections. A change between unrelated units can start tomorrow.
- **Rotina → habit → Pausar até** includes the selected final day. Return early with **Retomar hoje**. **Rotina → Arquivados** brings a saved habit back under the same ID. Old archives require at least one surviving definition.
- **Frequência → Meta semanal flexível** counts one success per distinct date when the day's target is reached. The target stays fixed in a partial week. Paused days are rest days. Changing the week start regroups dates. Weekly goals are reported separately from daily completion and streaks.
- **Lembrar neste celular** or **Lembrar neste Mac** is off by default. Choose the device, allow notifications and save a local time. **Concluir** marks the target and **Adiar 10 min** requests another alert within the same day. Android delivery is approximate. macOS schedules up to 60 upcoming alerts and refreshes this queue on use. Open the diary regularly to refresh it. Preferences and action counts stay on the device.
- Upgrade both devices before using new features. The first change requiring the new data format adds a schema marker. Version 0.33 rejects that snapshot and retains its own data until updated. Use **Exportar cópia** before upgrading. If startup detects invalid records, use **Recuperar diário** to export the original or restore a valid file. The Mac also offers its most recent valid copy. Sync stays suspended during recovery.

## Run on a Mac

Use Node.js 22.12 or newer with its C headers, npm and Xcode Command Line Tools for the native reminder module. From the repository root, run:

```sh
npm ci
npm start
```

Run `npm test` for the diary, sync, history, and voice tests. To build the Apple Silicon desktop app:

```sh
npm run build:mac
open "dist/Monk Habit Tracker-darwin-arm64/Monk Habit Tracker.app"
```

## Install on Android over USB

The app supports Android 12 and newer. On your Mac, install JDK 17 and the Android SDK with Platform 36, Build Tools 35.0.0, and Platform Tools. The Gradle wrapper is included.

```sh
export JAVA_HOME="$(/usr/libexec/java_home -v 17)"
export ANDROID_HOME="$HOME/Library/Android/sdk"
(cd android && ./gradlew assembleDebug lintDebug)
```

On a Galaxy, open **Settings → About phone → Software information** and tap **Build number** seven times to enable Developer options. Turn on **USB debugging**, connect a data cable, and accept the authorization prompt on the phone. Then run:

```sh
"./scripts/Instalar no Galaxy.command"
```

The installer uses `android/app/build/outputs/apk/debug/app-debug.apk`. Open the app and add the water habit before placing the water widget on your home screen.

## Local diary storage

Small diaries are stored as a single register map. Once the serialized base reaches 128 Ki UTF-16 code units, check-ins, counter updates and voice edits can write a cumulative journal of up to 16 Ki code units. Each entry is a complete versioned register. Repeated edits of one register replace its previous journal entry. A full save, including an import, writes the consolidated base before removing the journal. Both can be replayed safely with the usual logical-clock merge.

The WebView and Electron renderer use `retiroData` and `monk.diaryChanges` together. On Android, private atomic files `diary.json` and `diary-changes.json` mirror those records. A failed native write leaves a retry action and the next write attempts a full mirror. Recovery checks all available parts before syncing. File writes and Web Storage do not share a transaction.

**Exportar cópia** and sync use the complete merged diary. Keep a separate export before changing versions. Older builds do not read the journal, so copying only the base or downgrading in place can omit recent edits.

## Cloud sync and backups

In **Ajustes → Sincronização e backup**, enter the private recovery code for your provisioned diary on each device. A linked device syncs changes directly with Supabase while Monk is open. It retries after a connection failure and checks again when reopened. Widget taps collected while Monk is closed enter the diary when the app next opens. Concurrent updates are merged with the same per-record logical clocks as Wi-Fi sync.

**Exportar cópia** saves a readable JSON file. **Restaurar arquivo** shows the number of records before you confirm. Closing the preview leaves the diary unchanged. Confirming merges the backup and keeps the newest revision of each record. A fresh device can restore the whole file offline. Keep the recovery code and exported files private. The Mac also keeps the previous diary on the first change each day in `~/Library/Application Support/retiro/backups/`.

The Supabase project uses the migration under `supabase/migrations`. Only the administrator can provision a diary. To provision one, generate 32 random bytes and save their unpadded base64url encoding as the recovery code. Derive a 32-byte HKDF-SHA256 access token from those bytes with salt `monk-diary-v1` and info `access`. Insert only the SHA-256 hex digest of the lowercase hex token into `monk_private.diaries(vault_id)`. The app derives a separate AES-256-GCM key locally. Its public API key alone cannot read, write or create a diary.

## Pair the phone with the Mac

1. Connect both devices to the same Wi-Fi network. Open **Ajustes → Sincronização e backup** on the Mac to see its address and pairing code.
2. Enter those values under **Ajustes → Sincronização e backup** on Android and tap **Sincronizar agora**. Allow local network access if macOS asks.
3. Keep Monk open on the Mac. When the Android app is in the foreground and the Mac is reachable, their diaries sync. You can keep logging offline between syncs.

Pairing uses an encrypted connection at the application level (AES-GCM) over local TCP port 43821. Keep the pairing code private. If the Mac’s local IP address changes, update it on the phone.

## Enable voice logging (optional)

On Android, add a habit to your routine before recording it. For example, after adding **Seguir a dieta**, say *“segui a dieta hoje”* to check it off. Tap the microphone widget, allow microphone access if prompted, and speak when **Ouvindo…** appears. Pause after speaking to save a clear command automatically. The speaker button toggles spoken receipts for this device. Receipts use an installed Portuguese voice. Choose **Digitar comando** to type. If microphone permission is denied, Monk opens this text field automatically. You can return to voice without submitting anything. On the current day, press **⌘J** on Mac or **Ctrl+J** with an Android keyboard to type without opening the microphone. Enter submits the text, and Shift+Enter adds a line. **Desfazer** reverses the last entry and selects the original typed command for editing. Text is interpreted locally. The resulting diary entries follow your existing sync settings.

For example, type *“Bebi 1,5 L de água e estudei inglês por vinte e cinco minutos.”* Use *“mais”* for a second distinct serving, such as *“Bebi 500 ml de água e mais 250 ml.”* Check the receipt before closing. The local parser recognizes a limited set of Portuguese phrases and may miss a habit in a complex sentence.

With no Gemini key, Monk uses the Android speech recognizer if available.

Voice logging sends up to 15 seconds of audio and your active habit definitions to Gemini 3.1 Flash-Lite. The app validates the returned actions before updating the diary. It keeps the recording in memory. Google’s handling of the request depends on the API tier. [Gemini API terms](https://ai.google.dev/gemini-api/terms)

For a personal installation, create two keys for the Gemini Developer API in your own Google project and restrict them to the Generative Language API. On the Mac, save each key as plain text in a separate private file under `~/Library/Application Support/retiro/`:

| Filename | Used by |
| --- | --- |
| `gemini-mac` | The desktop app when you record on the Mac |
| `gemini-galaxy` | The phone, provisioned through the USB installer or an authenticated sync with the Mac |

Give both files owner-only permissions (`chmod 600`). Once provisioned, the phone can use voice logging with the Mac turned off. Voice requires internet access. Manual check-ins and the water widget work offline.

## Where the code lives

| Directory | Contents |
| --- | --- |
| `web/` | Shared diary UI, themes, habit model, and voice interpretation |
| `android/` | Native Android shell, home-screen widgets, and Gradle wrapper |
| `desktop/` | Electron shell, local storage, and encrypted sync server |
| `tests/` | Node.js tests for habit tracking and sync behavior |
| `scripts/` | USB installer for a connected Android phone |
| `docs/` | Design studies and the original voice feature plan |

Android also keeps the latest validated diary in a private, atomic file on this device. On launch, Monk reconciles it with the WebView diary using the same per-record ordering as sync. If the WebView diary is unreadable, use **Recuperar diário → Usar cópia do aparelho** when available. A warning lets you retry a failed local copy. This protection starts with 0.35.0 and does not survive uninstalling or clearing app data. Keep a separate export.
