# 360° Viewer - Hemisphere

An embeddable 360° panorama viewer for Google Sites — a self-hosted Thinglink alternative built with GAS + Pannellum.
The installer and registered editors can add hotspots with labels, descriptions, links, photos and audio to 360° images or 2D maps. Visitors can explore the tour and answer **flip-card quizzes**.
Runs as a **container-bound** Google Apps Script (bound to a Google Spreadsheet).

> The interface is currently in Japanese. Setup instructions below include the Japanese menu labels.

---

## Table of Contents

- [Setup](#setup)
- [Register and suspend editors](#register-and-suspend-editors)
- [Usage](#usage)
- [Bulk Input Sheet Integration](#bulk-input-sheet-integration)
- [Tech Stack](#tech-stack)
- [File Structure](#file-structure)
- [Releases](#releases)
- [Licenses](#licenses)
- [Spreadsheet Sheet Structure](#spreadsheet-sheet-structure)
- [Troubleshooting](#troubleshooting)

---

## Setup

> **School rollout is on hold.** Visitor identification, Google authorization prompts, retirement of old deployments and rejection of saves from old sessions or suspended accounts remain unverified in a school environment. Use only synthetic data and test accounts in an approved, isolated environment. Until the deployment can identify individual visitors reliably, allow public viewing only. Do not import a real roster.

**Existing tours** require [migration and recovery](docs/member-migration.md) before switching over. Skip the fresh setup below. Stop writes, back up the tour privately and run **設定 → 移行前の点検（読取のみ）** to check counts and issues. Retire or update every old deployment. Verify that both old links and previously opened tabs cannot save before selecting **既存ツアーを移行・再開**. If interrupted, recheck the backup and resume with the same installer, parent spreadsheet and script. Keep old versions offline and do not switch over until migration is verified.

### ① Prepare a 360° image on Google Drive

1. Upload an equirectangular 360° image to Google Drive
   (Or upload directly from the viewer's edit mode using the photo upload feature)
2. Limit sharing to the intended audience. For anonymous direct viewing, grant “Anyone with the link” viewer access only to approved test images or their dedicated folder.
3. Copy the link
   - **Single image**: share link to the file
   - **Multiple images**: share link to the folder (lists all images in the folder)
   - **If using photo upload**: set `IMAGE_DRIVE_URL` in config to a **folder** URL (not a file URL)

---

### ② Create a Google Spreadsheet

1. As the installer, create a blank, private spreadsheet in [Google Sheets](https://sheets.google.com). Keep it outside shared drives and public image folders. Only the installer can own and access the parent spreadsheet, bound script and backups. Never share them with editors.

---

### ③ Add Apps Script to the Spreadsheet

1. In the spreadsheet menu, click **"Extensions"** → **"Apps Script"**
2. Use the [seven distribution files](docs/DEVELOPMENT.md) from the repository root. Paste `Code.js` into the script file (`Code.gs`), create matching HTML files for `index.html`, `styles.html`, `app.html`, `delivery-lab.html` and `progressive-client.html`, and show the manifest in project settings to update `appsscript.json`. You can also use [clasp](#local-development-clasp).
3. The default manifest uses only Drive v3 as an advanced service. For [optional Classroom access](docs/classroom-setup.md), retain Drive and all existing scopes, add Classroom v1 and the three listed scopes, and authorize the changes as the installer.

---

### ④ Register the installer and set the image URL

1. Reopen the parent spreadsheet as the installer. Run **設定 → 初期設定・更新** and grant the required permissions. This binds the sole administrator to the parent spreadsheet and script. If setup fails, follow the [recovery instructions](docs/member-migration.md) before entering any data.
2. Check for `config`, `info`, `scenes` and three sheets containing only headers (`members`, `groups` and `hotspotOwners`). Paste the Drive URL from step ① into `IMAGE_DRIVE_URL` (B2 in a new `config` sheet).

---

### ⑤ Deploy as a Web App

1. In the Apps Script editor, click **"Deploy"** → **"New deployment"**
2. Settings:
   - **Type**: Web app
   - **Execute as** the installer (“Me”).
   - **Who has access** should match the approved test audience. The supplied `ANYONE_ANONYMOUS` setting includes anonymous visitors. Check organizational restrictions before sharing.
3. Click **"Deploy"** → copy the **Web app URL**
4. Paste the deployed HTTPS `/exec` URL directly into `WEB_APP_URL` on the `config` sheet.

Open `/exec?mode=edit` directly while signed in to the registered Google account. Only the installer can edit initially. Test [registration and suspension](#register-and-suspend-editors) on this same deployment in separate browsers with the installer, registered, unregistered, suspended and anonymous users. Running as the installer can leave visitor identity unavailable. The installer’s own session or a development preview alone cannot establish readiness for school use.

The edit URL for the same deployment and membership do not expire. If Google signs you out, sign back in with the same account and reopen the link. Legacy links with a shared key open read-only. Unidentified, unregistered or suspended users can only view the tour.

The server checks access again on each write. If it recognizes the same account but a check of the parent spreadsheet, its sharing settings or the roster fails temporarily, the server rejects the write and the open form keeps your input. Wait briefly and try again. If the hotspot was deleted or is outside your scope, the form also keeps your input. Any move in progress is canceled and you return to normal editing. Check the hotspot and your editing scope.

If your account changes, your identity becomes unavailable or your access is suspended, the editor discards unsent input, including a separate draft started while another save was pending. A save already sent may have succeeded. Saves are never retried automatically. [Check the saved result](docs/hotspot-edit-session-recovery.md) before retrying, including after a connection failure.

Use `/exec?mode=public` for embeds and QR codes. The edit page cannot be embedded.

---

### ⑥ Embed in Google Sites

#### Method A (URL embed)

1. Open your Google Sites page in edit mode
2. In the right panel, click **"Embed"** → **"Embed URL"** and paste the public viewing URL
3. Click **"Insert"** → resize and save

#### Method B (iframe embed)

1. Open the viewer and click the **link icon** in the top right
2. Select **iframe** and copy the public embed code.
3. In Google Sites, click **"Embed"** → **"Embed HTML"** and paste the code

---

## Register and suspend editors

As the installer, open `/exec?mode=edit`, select the pen, then **その他の操作 (…) → メンバー管理**. To create a group first, use **班を作成**.

1. Select **メールで追加** and paste test addresses separated by spaces, commas or line breaks. Alternatively, select **Classroomから追加**, choose an active class and section you teach, check names with **メールを表示**, then select individuals or **全選択** (select all). If Classroom is unavailable, use the email option.
2. Select **班と範囲へ** to choose a group and editing scope. Use **追加内容を確認** to review new, existing, duplicate and invalid entries. Confirm with **○人を登録** (register the displayed number). Imports preserve existing groups, scopes and suspensions. Use **設定** on the individual row to change group or scope. This manual import sends no invitations, writes nothing to Classroom and never syncs withdrawals or transfers.
3. Use **停止** on an individual or group row to suspend editing, including saves from tabs that were already open. Use **再開** separately for each suspension. When both are cleared, reopen the edit URL.

Editors can create hotspots, explanations, quizzes and photo or audio attachments. By default, they can move, change or delete only their own work (**自分のみ**). **自分と同じ班** also covers work created in a group if the author and the person editing it both currently belong to that same active group. **編集者全員** covers work with an identifiable editor.

Only the installer can change hotspots created by the installer, carried over from a previous version, imported in bulk, missing an author or sharing a duplicate ID. The installer also manages source images and maps, scene order, the home scene, sharing settings, media folders, bulk imports and membership.

### Transfers and roster deletion

When a student transfers or leaves, normally suspend the individual. Suspension keeps the roster entry. Only the installer should remove it, and only when a retention deadline or school policy requires deletion. Test the procedure on an isolated copy with synthetic data. Never use a real roster for testing.

1. Suspend the individual first. Stop all writes, wait for pending saves and imports to finish, then make a private backup of the parent spreadsheet and related data.
2. In the parent spreadsheet’s `members` sheet, match both `memberId` and `email`. If exactly one row matches, **delete the entire row**. Clearing cells leaves a blank row that can make the roster unreadable. Preserve the header, other rows and author IDs in `hotspotOwners`.
3. Reload the roster. Before allowing writes again, verify that only the intended entry is gone and only the installer can change work whose author is now unknown. Never reassign ownership. Registering the same email again creates a new ID without restoring access to the old work.

Deleting the roster entry leaves the work, attachments and backups intact. Apply the school’s retention policy separately to the parent spreadsheet, work, attachments and backups. Remove data due for deletion and keep deleted entries out of any restored roster.

## Usage

### Moving between photos

In folder mode, use the previous and next buttons at the bottom, or open the horizontal photo list beside the scene name and number. The list overlays the photo without resizing it. Cards use 9% of the viewport width (94–124px). In public view they measure about 94 × 86px at a viewport width of 390px and 122 × 105px at 1360px. Editing controls require a minimum height of 88px. See the [measurement conditions and limitations](docs/tour-editor-results.md).

Opening the list loads thumbnails near the visible area. When the installer opens the editing URL, the app saves missing thumbnails in the existing `Hemisphere Hotspot/thumbnail` folder; viewing URLs only read images. Source IDs and content checksums prevent duplicate generation. Sharing permissions remain unchanged.

In fast mode, hover over a photo card with the mouse or focus it for 180 ms to prefetch the destination image. Jump markers work the same way in read-only views. Only one image is prefetched at a time. Both `direct` and `auto` use the direct URL, while `base64` uses GAS. Editing, high quality, data saver and 2G disable image prefetching.

Read-only views also fetch hotspot and orientation data with the image. Set `hotspotPrefetch=0` to disable jump marker prefetching, priority for jump destinations and automatic attachment prefetching. Set `metadataPrefetch=0` to stop background scans for hotspot and orientation data. Neither setting disables prefetching when you hover over or focus a photo card.

The Google-only comparison lab at `?deliveryLab=1` compares a single image, preview-to-full refinement, and preview-to-tile refinement using private Drive derivatives served through GAS. The regular viewer retains single-image delivery. See the [setup and measurement notes](docs/google-progressive-delivery.md).

Fast single-image delivery now encodes the same JPEG bytes locally in GAS V8 to reduce conversion time without changing image quality. The lab can compare the old and new conversion methods and report server-stage durations; this comparison needs no prepared derivatives. See [profiling and measurement notes](docs/image-delivery-profile.md).

Theme switching remains available while a scene loads. After the first scene is displayed, applicable fullscreen, home, quality, and gyro buttons stay in place but remain disabled until the next image is ready, including after a loading failure. A successful retry enables them again. Controls that do not apply to the current mode remain hidden.

### View Mode (for students)

- Drag to navigate the 360° view (2D flat maps support scroll and zoom)
- Hover over a marker or focus it to see its name. Each 22px marker has a 44px target. Click, tap, or press Enter or Space to open details on the right or, at widths up to 700px, at the bottom.
- Drag the background to look around with the panel open. Select a photo to enlarge it or press play to hear audio. Esc closes the enlarged photo first, then the panel. Quizzes open as flip cards.
- Select a jump marker to go to its destination. Panels, quizzes and tooltips use a translucent liquid glass finish. The viewer has no permanent instruction bar.
- **Viewer controls** share one glass toolbar at the top right. It starts expanded. Select the rightmost chevron to collapse it and the three dots to reopen it.
  - **Fullscreen**: Enter fullscreen mode
  - **Home**: Jump to the scene marked as home in `scenes` (folder mode only)
  - **Quality** shows the current setting as a speedometer (fast) or HD (high). Select it to switch quality.
  - **Gyro** (mobile only): Tilt your device to control the view
- **Sharing** generates a public link, iframe or QR code for viewing only.
- **URL parameters**: `?mode=internal` / `?mode=public` opens a read-only view; `?quality=high` / `?quality=fast` sets the initial quality

### Edit Mode (installer and registered editors)

1. Open the deployed `/exec?mode=edit` URL and select the pen icon at the top right. It appears only if you have editing permission.
2. Select **+** on the left and click a location on the photo. Keyboard activation starts at the center.
3. Choose an explanation, quiz or jump. Single images cannot have a jump destination. Opening the form closes the photo list and hides the navigation and editing tools.
4. Fill in the form. The white check on blue saves a new marker or updates an existing one. Select × to cancel or, for a new marker, the left arrow to return to the type selector.
   - **Label** (required for ordinary markers; in jump mode the label field is hidden and disabled, new jumps stay blank, and an existing saved label is preserved)
   - **Description**
   - **Link**: External URL (https://...)
   - **Marker style**: three shapes, twelve colors, and thirteen icons (info/photo/**audio**/link/Wi-Fi/**quiz**/eye/warning/flag/animal/leaf/flower/historic)
   - **Photo** — Upload a JPEG, PNG or WebP in either mode. In folder mode you can also choose a photo from the same folder.
   - **Audio** (optional, one item maximum): Select, trim, adjust, and encode audio to MP3 in the browser, then attach it to the hotspot
   - **Jump to scene** (folder mode only, required): Navigate to another scene on click. View mode shows the latest destination scene name, falling back to the saved label and then the ID only when the target is missing
5. Select a marker within your editing scope. To open the action menu, right-click or long-press the marker, or focus it and press **Shift+F10**. The icons appear in one row. Use the pencil to edit, the four-way arrow to move or the trash can to delete after confirmation.
   - Select the **four-way arrow** in the form and drag the marker. The curved left and right arrows undo and redo unsaved position changes. Select × to cancel the adjustment. The check returns to the form without saving. Clicking or tapping the photo sets the position and returns to the form. Dragging the background leaves the position unchanged.
   - Save or cancel the form, then select the **eye icon** to preview saved changes. Select the pen to resume editing. Both switches preserve the current photo, direction and zoom, even if you navigate during preview.
6. **Folder mode (installer only)**: right-click an image in the scene list → "Change settings" (saves name, type, and north correction together), "Set as home", "Show properties", or "Delete photo". Renaming preserves the original image extension. Because 360 and 2D coordinates have different meanings, a scene with saved hotspots cannot switch between those types until its hotspots are deleted
7. **Upload photo (installer only)**: Use the **"⬆ Upload photo"** button in the scene list to upload a 360° panorama or 2D flat map directly to Google Drive (requires a folder URL in config)
   - If you lose access during a batch upload, check the completed count against the Drive folder and scene list. Upload only photos you have confirmed are missing.
8. **Refresh scene list**: In folder mode, click the **refresh button (↻)** at the left of the scene list to reload the image list
9. **Bulk input sheet integration** (installer only, folder mode): Use "Update bulk input sheet list" and "Import from bulk input sheet" to register hotspots in bulk (see [details](#bulk-input-sheet-integration))

Supported image extensions (jpg/jpeg/png/gif/webp) are hidden in the scene list, settings dialog, photo and jump selectors, and jump tooltips. The formal Drive name and the `scenes` value keep their extension, and "Show properties" displays that formal name.

A Drive name beginning with `=` is stored in `scenes` as literal display-name text, never as a spreadsheet formula.

Marker value catalogs:

- Shape IDs: circle / square / diamond (legacy `star` values are read as `circle`)
- Color IDs: blue / cyan / teal / green / lime / yellow / orange / red / pink / purple / gray / white
- Icon IDs (new selections): info / photo / audio / link / wifi / quiz / eye / warning / flag / animal / leaf / flower / historic

Legacy `star` data falls back only while reading and restoring the editor. Loading does not rewrite the sheet automatically or replace localStorage values. Saving an edited legacy marker may store `circle`. Legacy `video` values are hidden from new selections, but existing markers keep their original value and SVG while viewing, editing, and saving. `audio` is available as a normal new selection, but audio attachments remain independent and never overwrite the icon selected by the user. The `video` and `audio` icons do not add media behavior by themselves; `quiz` remains the only icon with special flip-card behavior.

Use **移動を取り消す** or Esc to cancel before choosing a destination. Starting "Move" from the context menu dims the original marker and shows a matching preview marker that follows the pointer or touch position. A simple click or short tap commits the move: 360 scenes convert it to yaw/pitch, while 2D scenes convert it to percentages within the displayed image. Panorama drags, points outside a 2D image, Escape, scene changes, and leaving edit mode do not commit. The real marker changes only after the save succeeds. While a hotspot create, update, or delete request is pending, settings for that scene wait; the server also rejects coordinates if the scene type changed after capture. After a move save request is submitted, scene switching and edit/delete/move actions that could conflict wait for the response so the sheet and the visible marker cannot overwrite each other.

### Hotspot Audio

- Each hotspot has zero or one audio attachment. Selecting a new source replaces rather than appends; audio may coexist with photos, descriptions, and links, but jump hotspots cannot carry audio
- Inputs may be M4A, MP3, or WAV. Five minutes / 50 MB or less is recommended; files over ten minutes or 200 MB and audio with three or more channels are rejected
- The trim range is 0.5–120 seconds (up to 30 seconds initially). Gain may be AUTO with a -20 / -18 / -16 dBFS target, or manual within ±6 dB
- Output is `audio/mpeg`, 48 kHz, 192 kbps CBR. An encoded MP3 over 4 MiB cannot be attached
- Loading, waveform display, preview, editing, and MP3 encoding happen only in the browser. The result panel's Attach button returns the MP3 to the hotspot form, where it remains client-only until Save. Hemisphere does not show an MP3 download action
- Closing the audio editor with its top-right button or Escape discards only the unconfirmed audio edit and preserves an attachment already pending in the form. Existing audio can be kept, replaced or removed explicitly. A connection failure leaves the open form and pending attachment intact. Losing editing access discards unsaved input and pending audio.
- The form labels saved media as “Attached audio” and pending media as “Audio to attach.” Internal Drive names containing timestamps or UUIDs are never shown in the public details panel or editor form
- The public details panel renders a `preload="none"` player and “Preparing audio…” immediately, then lazily requests an association-validated Base64 Data URI through GAS. Playback never starts automatically
- On PCs, a short sustained hover or keyboard focus starts prefetching. Requests for the same identity share one in-flight operation and a small bounded cache. Scene changes stop playback, close the details panel, and invalidate stale responses
- Audio is stored in `Hemisphere Hotspot/audio`. Replacement, removal, and hotspot deletion clean up only unreferenced files inside that authoritative folder
- Large or long sources are constrained by device memory, GAS request/execution limits, and Drive capacity. Trim more aggressively or convert to a smaller source before retrying
- Mediabunny and `@mediabunny/mp3-encoder` are pinned to 1.50.8. See [Third-party software](#third-party-software) for licenses

### Hotspot Attachment Folder

The installer’s “Hotspot folder” button in edit mode opens the following root beside the container spreadsheet. Attachment folders are kept outside `IMAGE_DRIVE_URL` and excluded from scene listing, public subfolder traversal, scene registration, and scene deletion.

```text
Hemisphere Hotspot
├── photos
└── audio
```

Setup/update, the first photo or audio save, and opening the folder all use the same structure manager. When authoritative legacy photo or audio folder IDs exist, the folders themselves are moved and renamed, preserving child-folder IDs, file IDs, and all photo/audio IDs in `info`. A failed transaction restores prior names and parents and trashes only newly created empty folders where possible. If full rollback fails, processing stops with an administrator-review structure error. Same-name folders are never adopted or merged by name alone.

### Quiz Mode (Flip Card)

Setting a marker's icon to **"Quiz"** makes it open a flip card instead of a standard details panel.
Great for inquiry-based or fieldwork learning where students interact with "question → answer" pairs.

**How to set up:**

1. Add or edit a hotspot in edit mode
2. In the "Marker style" panel, set **Icon = Quiz**
3. In **Description**, enter `question text|answer text` (pipe-separated)
   - Example: `What year was this bridge built?|1954`
   - If `|` and answer are omitted, the card shows "No answer set"
4. (Optional) Set a **Link** URL to show a "Learn more" link on the answer side

**Student interaction:**

- Click the marker → the question card opens
- Click the card → it flips to reveal the answer (click again to flip back)
- Close with the `×` button or by clicking the dimmed area outside the card

---

### 2D Flat Maps

- The `2D` / `360` type in `scenes` is the authoritative display setting.
- Only an unregistered Drive image uses `[2D]` in its filename during first sync. Adding or removing the tag later does not change its stored type, and existing tags are not removed.
- Selecting "2D flat map" during upload writes `2D` directly to `scenes`; it no longer adds a `[2D]` filename prefix.
- Hotspots (labels, descriptions, links, jump targets, etc.) work the same way in 2D mode

### Home Scene

- The home flag in `scenes` is authoritative and is normalized to at most one root-folder image.
- Only an unregistered image uses `[HOME]` as a first-sync migration candidate. Renaming an already registered file does not change its home flag or remove the tag.
- Selection priority is an existing valid home, the first newly registered `[HOME]` image, then the first image by scene order.

### Subfolders in Folder Mode

- If a folder URL is set in config, images in subfolders are also displayed hierarchically
- Click a folder to verify it belongs under the configured root by walking only toward its parents, then sync and show only that folder's direct children; use "← Back" to return. Startup never recursively scans every subfolder.

### Drive / scenes Sync, Cache, and Partial Success

- The root is synced on initial display and scene-list refresh, a subfolder when opened, and an upload target after Drive creation. Joined Drive + `scenes` results are cached briefly.
- Upload, integrated settings changes, explicit delete, automatic registration, home normalization, and lazy northOffset storage invalidate the affected folder cache.
- A file missing from a Drive listing is never enough to delete its `scenes` row or `info` hotspots. Those rows are removed only after an explicit edit-mode delete successfully trashes the Drive file.
- If Drive upload succeeds but `scenes` registration fails, the Drive file is retained and the UI reports partial success; a later folder sync can register it.
- Rename updates Drive before `scenes`. A post-Drive failure is reported and a later sync repairs the display name using the Drive update timestamp.
- If cleanup after a successful explicit Drive delete fails, the UI reports which downstream data may remain.
- If only cache invalidation fails after Drive and sheet updates, the completed stages remain successful and the UI reports partial success.
- When a Drive file moves between folders, sync updates the parent ID on the same `scenes` row and invalidates both the previous and current parent caches without duplicates. Cache-only failures keep the completed sheet update and return a warning with the affected folder IDs in logs.
- Scene properties require installer access because the API returns Drive URLs and media metadata. Direct calls from normal, public, or internal views are rejected.

---

## Bulk Input Sheet Integration

After setup, the installer can import hotspots from a separate spreadsheet. Only the installer can modify these hotspots.

### Setup

1. Prepare a bulk input spreadsheet
   - **Create from menu**: Run **"設定"** → **"一括入力用スプシを作成"**. A sheet is created beside the container only when no official ID exists; headers, widths, and dropdown validation are prepared automatically when possible.
   - ScriptProperties `STUDENT_SHEET_ID` is the sole authoritative link. A valid existing ID is verified and reused rather than replaced by another new sheet.
   - Config `STUDENT_SHEET_URL` is display-only. Editing it never changes the link; create, update, and import repair it from the spreadsheet opened with the official property ID.
2. Set up the following column structure in the bulk input sheet (row 1 = header):

| Column | Content |
| ------ | ------- |
| A | No. (row number, optional) |
| B | Target scene (image name) |
| C | Label |
| D | Description |
| E | Link URL |
| F | Photo (image name in the same folder) |
| G | Jump to (image name) |
| H | Status ("Done" when imported) |

### Operations in Edit Mode

- **Update bulk input sheet list**: Run from **その他の操作** in edit mode. Sets dropdown validation for columns B, F, and G based on the folder's image names. (Can also be run from **"設定"** → **"一括入力用スプシを更新"**.)
- **Import from bulk input sheet**: Imports only rows whose target, photo, and jump names resolve to exactly one configured image, then marks those rows as "Done". Ordinary markers require a label; jump rows preserve a blank label. Missing or duplicate-name references and blank-label ordinary rows remain pending.

### Settings Menu (Bulk Input)

| Menu item | Description |
| --------- | ----------- |
| 一括入力用スプシを作成 | Creates only when the official ID is missing; otherwise verifies the existing sheet |
| 一括入力用スプシを更新 | Repairs the official URL, blank headers, and dropdowns for columns B, F, and G |
| 一括入力データを取り込む | Imports pending rows from the official sheet and toasts imported/skipped counts |

> Only available in folder mode with `IMAGE_DRIVE_URL` set to a folder URL.
> Pitch/Yaw are set to 0 on import — adjust hotspot positions manually in edit mode as needed.

---

## Tech Stack

- **Pannellum** 2.5.6 — 360° panorama viewer (CDN: jsDelivr)
- **Google Apps Script (GAS)** — backend & data storage (V8 runtime)
- **Google Sheets** — stores config and hotspot data
- **Google Drive** — stores 360° images and photos (accessed via DriveApp & Drive API v3)
- **Mediabunny / @mediabunny/mp3-encoder** 1.50.8 — in-browser audio decoding and MP3 encoding, bundled as pinned GAS HTML

---

## File Structure

```text
360viewer/
├── src/                ← Editable server and client sources
├── Code.js             ← Generated GAS backend
├── delivery-lab.html   ← Delivery comparison page
├── progressive-client.html ← Progressive delivery client
├── index.html          ← Main HTML shell, includes styles and app
├── styles.html         ← CSS loaded from index.html
├── app.html            ← Generated audio vendors, audio editor and viewer JavaScript
├── vendor/             ← Third-party license texts
├── scripts/            ← Vendor synchronization and integrity checks
├── appsscript.json     ← GAS project settings (timezone Asia/Tokyo, V8, web app config, etc.)
├── package.json        ← Playwright harness dependencies and commands
├── playwright.config.js← Responsive browser test configuration
├── tests/              ← Node.js regression tests and local browser harness
├── .clasp.json.example ← Example clasp config (.clasp.json is not committed)
├── .claspignore        ← Files excluded from clasp push
├── LICENSE             ← MIT license for this project
├── README.md           ← Japanese README
└── README.en.md        ← English README
```

### Local UI Preview (Playwright)

The local harness renders the real `index.html`, `styles.html`, and `app.html` files used by GAS. It replaces only `google.script.run`, Pannellum, and image fixtures; production code never imports the harness.

```powershell
npm ci
npm run check
npx playwright install chromium  # Only when no usable Chrome/Chromium is installed
npm run preview:ui
```

Open a URL such as `http://127.0.0.1:4173/?mode=public&sceneType=360`. Supported `mode` values are `public`, `internal`, and `edit`; supported `sceneType` values are `360` and `2D`.

Run the responsive coordinate, overflow, and scene-list interaction checks with:

```powershell
npm run test:browser
```

To write post-change screenshots and coordinate JSON to `output/playwright/after/`, run `$env:UI_CAPTURE_PHASE='after'; npx playwright test --grep "after screenshots"` in PowerShell. `output/playwright/` is excluded from both Git and clasp.

### Local Development (clasp)

Using [clasp](https://github.com/google/clasp):

1. Install clasp: `npm install -g @google/clasp`
2. Log in: `clasp login`
3. Copy `.clasp.json.example` to `.clasp.json` and set `scriptId` to the script bound to the isolated test spreadsheet.
4. Follow the [GAS workflow](docs/codex-gas-workflow.md). Rebuild and test changed sources, check the destination, all seven files and site-specific settings before uploading. Updating the script source and updating the deployed web app are separate operations.

---

## Releases

The [v3.0.0 notes](docs/releases/v3.0.0.md) and [GitHub Releases](https://github.com/takikomirice/360viewer-Hemisphere/releases) describe earlier versions. Use the [migration guide](docs/member-migration.md) to switch existing tours to membership-based editing.

---

## Licenses

This project is distributed under the [MIT License](LICENSE).

### Third-party software

#### Mediabunny 1.50.8

- Package: `mediabunny`
- License: Mozilla Public License 2.0 (MPL-2.0)
- Source: <https://github.com/Vanilagy/mediabunny>
- Documentation: <https://mediabunny.dev/>

#### Mediabunny MP3 Encoder 1.50.8

- Package: `@mediabunny/mp3-encoder`
- License: Mozilla Public License 2.0 (MPL-2.0)
- Source: <https://github.com/Vanilagy/mediabunny/tree/main/packages/mp3-encoder>
- Documentation: <https://mediabunny.dev/guide/extensions/mp3-encoder>

#### LAME 3.100

The MP3 extension bundles a WebAssembly build of the LAME MP3 Encoder. LAME is licensed under the GNU Lesser General Public License (LGPL); project information is available at <https://lame.sourceforge.io/>.

The audio vendor bundle in `app.html` and the license texts in `vendor/` are synchronized from the official packages by `scripts/sync-audio-vendor.js`. The package MPL-2.0 license texts are retained in `vendor/`.

---

## Spreadsheet Sheet Structure

The private `members` sheet stores editor IDs, emails, groups, scopes and suspensions. `groups` stores group IDs, names and suspensions. `hotspotOwners` records the hotspot ID, author ID and group at creation. Use member management for routine changes and leave ownership records intact. Only the installer may [delete a roster entry](#transfers-and-roster-deletion) or [repair a damaged roster](docs/hotspot-edit-session-recovery.md#設置者もメンバー管理を開けないとき).

### config sheet (settings)

| Column | Content |
| ------ | ------- |
| A | Setting key (e.g. `IMAGE_DRIVE_URL`) |
| B | Value (Google Drive URL: single file or folder; folder supports subfolders and multiple images) |
| C | Description |

The primary settings appear in this order; other existing settings remain after them:

1. `IMAGE_DRIVE_URL`
2. `HOTSPOT_FOLDER_URL`
3. `STUDENT_SHEET_URL`
4. `WEB_APP_URL`

`HOTSPOT_FOLDER_URL` is the display-only URL of the authoritative root. Script Properties are authoritative: `HOTSPOT_FOLDER_ID` identifies `Hemisphere Hotspot`, `HOTSPOT_PHOTO_FOLDER_ID` identifies its direct `photos` child, and `HOTSPOT_AUDIO_FOLDER_ID` identifies its direct `audio` child. If absent, all three folders are created lazily on the first attachment save or folder-open action. Legacy `HOTSPOT_PHOTO_FOLDER_URL` and `HOTSPOT_AUDIO_FOLDER_URL` rows are removed only after a successful migration and only when blank or verified to reference the authoritative child; unexpected values remain with a warning.

### scenes sheet (per-image settings)

| Column | Content |
| ------ | ------- |
| A | Drive file ID (primary key) |
| B | Display name |
| C | Parent folder ID |
| D | Type |
| E | Home flag |
| F | Display order |
| G | northOffset |
| H | northOffset source (`xmp`, `none`, or `manual`) |
| I | Drive updated timestamp |
| J | scenes row updated timestamp |

Legacy `NORTH_<Drive file ID>` config rows are migrated when setup is re-run. Numeric values and `NONE` rows are removed only after equivalent scenes values are verified; invalid values, failed migrations, and conflicts with manual values remain in config.

In folder mode, images in the folder currently being viewed are matched to `scenes` by Drive file ID. Only unregistered images are batch-added at the end of that folder's order. Filename tags never overwrite type, home, order, or northOffset on existing rows. A missing Drive listing entry is not treated as deletion, and sync never changes `info`.

Public northOffset extraction is allowed only for an existing `scenes` row whose parent is under the configured root, whose type is explicitly `360`, and whose Drive MIME type is JPEG. Unregistered, root-outside, `2D`, and non-JPEG targets return `null` without reading the Drive Blob/XMP or creating a scene row. Single-image mode allows only the exact file configured in `IMAGE_DRIVE_URL`; `2D` display never consumes a stored northOffset.

### info sheet (hotspots)

| Column | Content |
| ------ | ------- |
| A | Saved timestamp |
| B | Image ID |
| C | Label |
| D | Description |
| E | Link URL |
| F | Pitch (vertical angle) |
| G | Yaw (horizontal angle) |
| H | Shape (circle / square / diamond) |
| I | Color (blue / cyan / teal / green / lime / yellow / orange / red / pink / purple / gray / white) |
| J | Icon (one of thirteen current values, including audio; video is legacy-compatible) |
| K | Photo ID (Google Drive file ID, optional) |
| L | Jump-to ID (target scene image ID for scene transitions, optional) |
| M | Hotspot ID |
| N | Audio ID (one optional MP3 file ID in `Hemisphere Hotspot/audio`) |

Use **設定 → 初期設定・更新** to create `config`, `info` and `scenes` on a new installation. Existing tours require migration first.
The `info` sheet is also auto-created on the first run of `saveHotspot`.
Repairing the exact legacy 13-column schema adds only column N. Existing hotspot IDs in column M stay in place and are never regenerated. Migration to membership-based editing does not perform this repair. Processing stops on unknown column layouts. Bulk input creates hotspots without audio and does not overwrite audio IDs on existing rows.
Legacy `star` shapes are normalized to `circle` when read, but loading does not rewrite the sheet automatically. Saving an edited legacy marker may persist `circle`.

---

## Troubleshooting

| Symptom | What to check |
| ------- | ------------- |
| Panorama image not showing | Check `IMAGE_DRIVE_URL` and the installer’s access to the image. Direct delivery also requires viewer access to the image. |
| Cannot save | Follow the [recovery guide](docs/hotspot-edit-session-recovery.md) to check the account, individual and group suspensions, scope and saved result. |
| Even the installer cannot open member management | Confirm that the app runs as the installer and the original parent spreadsheet is private. Check `members` and `groups` directly for missing headers, blank rows or duplicate IDs. Stop writes and back up the spreadsheet privately before repairing it. |
| Cannot embed in Google Sites | Check the "Who has access" setting in your deployment |
| Hotspots not showing | Check that the sheet name is `info` |
| Photo upload fails | Check that `IMAGE_DRIVE_URL` in config is set to a **folder** URL (not a file URL) |
| Audio encoding or attachment fails | Check the input format, duration, channel count and the 4 MiB MP3 limit. Check GAS request and execution limits, Drive capacity, account permissions and the saved result before retrying. |
| Public audio cannot be loaded | Check deployment and migration status, then verify that the `info` scene ID, hotspot ID and audio ID match a file inside the managed audio folder. |
| Bulk input sheet not working | Check that ScriptProperties `STUDENT_SHEET_ID` is valid, `IMAGE_DRIVE_URL` is a folder URL, and the script can edit the official input sheet. The create menu command reuses a valid existing ID. |
| Gyro not working / not shown | Supported on smartphones and tablets only. Requires HTTPS, browser support for DeviceOrientation, and may require user permission |
| Home button not shown | Must be in folder mode (folder URL in `IMAGE_DRIVE_URL`); check that at least one image exists |

### About Image Delivery

The default `delivery=auto` tries a direct image URL first and falls back to a Base64 data URI from Apps Script. Use `delivery=base64` to request that format immediately. The installer still needs access to the image.
