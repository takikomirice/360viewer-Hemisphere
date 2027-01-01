# Hemisphere

[English](README.md) | [日本語](README.ja.md)

Create and share interactive 360° tours and 2D maps with photos, audio, and quizzes. Hemisphere runs on Google Apps Script and Pannellum. Keep your images in Drive, place hotspots on them and embed the tour in Google Sites.

![A panorama fills the desktop viewer with the photo list open along the bottom](docs/images/readme/en/viewer.webp)

*Choose a thumbnail to explore another part of the building or garden. The English and Japanese examples use separately written tour content.*

## Quick start

Use a new, isolated test project with sample images and test accounts. **School rollout is on hold** pending verification of visitor identity, authorization, retirement of old deployments and rejection of unauthorized saves. Keep real rosters out of tests. For an existing tour, follow [migration and recovery](#existing-tours) first.

1. **Prepare a scene.** Put an equirectangular panorama in a dedicated Google Drive folder. Copy the folder link for multiple scenes, 2D maps or uploads. A file link works for a single panorama. Limit access to your test audience. Anonymous direct display requires viewer access for anyone with the link to the approved images or their dedicated folder.
2. **Create a private [spreadsheet](https://sheets.google.com)** outside shared drives and image folders. Keep the parent spreadsheet, bound script and backups accessible only to the installer who owns them. Open **Extensions → Apps Script**.
3. **Copy the five English files** from the same release. Save the project after adding the files.
   - Script — paste [`Code.js`](Code.js) into `Code.gs`.
   - HTML — create [`Index.html`](Index.html), [`Styles.html`](Styles.html), and [`App.html`](App.html) and paste the corresponding contents. Enter only the base name if the editor supplies the extension.
   - Manifest — in **Project Settings**, show the manifest and replace its contents with [`appsscript.json`](appsscript.json).
   - Optional Japanese pack — add [`Ja.js`](Ja.js) as `Ja.gs` for a total of six files.
4. **Reload the spreadsheet** and choose **Hemisphere → Set up or update**. Authorize as the installer, initially the only editor. Check for `config`, `info`, `scenes` and three header-only sheets (`members`, `groups`, `hotspotOwners`). In `config` paste the Drive link next to `IMAGE_DRIVE_URL` (B2). If setup fails, [check the installation](docs/member-migration.md) before entering data.
5. **Deploy → New deployment → Web app** in Apps Script. Execute as the installer (**Me**) and restrict access to the approved audience. The supplied `ANYONE_ANONYMOUS` setting allows anonymous visitors. Deploy and paste the HTTPS address ending in `/exec` into `WEB_APP_URL` in `config`, without query parameters.
6. **Open the tour.** Append `?mode=public` to view it or `?mode=edit` to open the editor directly while signed in as the installer. Check [editor access](#register-and-suspend-editors) before distributing links. If the deployment cannot identify visitors, allow public viewing only.

Both interfaces start in English, even on a Japanese device. With the pack installed, press the **文/A** button next to the theme button at the top right to switch between English and Japanese. In Sheets choose **Hemisphere → Switch to 日本語** separately. [Language settings and pack removal](#languages-and-updates)

**Contents** · [Explore](#explore-the-tour) · [Edit and preview](#edit-and-preview) · [Share](#share-and-embed) · [Editors](#register-and-suspend-editors) · [Updates](#languages-and-updates) · [Photos and audio](#photos-and-audio) · [Bulk input](#bulk-input) · [Sheets](#spreadsheet-reference) · [Troubleshooting](#troubleshooting) · [Development](#development) · [Licenses](#licenses)

## Explore the tour

Drag to look around a panorama or pan and zoom on a 2D map. In folder mode use **Previous photo**, **Next photo** or **Photo list** at the bottom. Select a thumbnail, or open a folder and use **Back** to return. **Go home** takes you to the starting photo.

Select a marker by clicking, tapping or pressing Enter or Space. Read the information, enlarge a photo or play the audio. Esc closes the enlarged photo first, then the panel. On a quiz, choose **Show answer** and **Back to question**. A jump takes you straight to another scene.

The top-right toolbar includes **Full screen** and a quality switch. Select the speedometer for **High quality** or HD for **Fast loading**. Use the chevron to hide the toolbar and the three dots to reopen it.

### Mobile viewing

Use the public viewing link (`/exec?mode=public`) on a phone. Swipe through the photo list, tap a marker and scroll inside the bottom panel. On supported devices, **Turn on gyroscope** lets you look around by tilting the phone. We recommend a PC for editing.

<img src="docs/images/readme/en/mobile.webp" width="320" alt="A marker opens a scrollable information panel below the panorama on a phone">

*Drag the background to keep exploring with the information panel open.*

## Edit and preview

1. Open `/exec?mode=edit` with the registered account. Select the pen (**Switch to editing**), then **+** (**Add hotspot**) and click the location. Activating + with the keyboard starts at the center.
2. Choose **Information**. Enter a **Label (display name)** and **Description**. You can add a URL under **Link** and change the marker under **Appearance**.
3. Open **Photos and audio**. Choose **Upload a photo…** for a JPEG, PNG or WebP, or choose a photo from the same folder in folder mode.
4. For narration, select **Choose audio to edit** and open a prerecorded M4A, MP3 or WAV file. Adjust the selection on the waveform, **Play selection**, then **Create MP3**. Listen to the result and select **Attach audio**. The attachment is still pending.
5. Select the blue check (**Save**) to save the hotspot and attachments. Close with × to cancel. For a new hotspot the back arrow returns to the type choices.

![The information editor shows the label, description, photo and audio attachment controls beside the scene](docs/images/readme/en/editor.webp)

*To add narration to an existing hotspot, open it in editing mode and select **Choose audio to edit** under **Photos and audio**.*

- **Quiz** — Choose + and a location again, select **Quiz**, then fill in the label, **Question** and **Answer** separately. Save to create a flip card. An optional link appears under **Learn more** on the answer side.
- **Jump** — In folder mode, choose **Jump** and a **Destination scene**. In jump mode the label field is hidden and disabled. New jumps save a blank label and existing labels are kept. The tooltip shows the destination’s current name, falling back to the saved label and then its ID if the destination is missing. Screen readers use the saved label when available.
- **Preview** — Save or cancel the form and select the eye (**Preview**). Open the hotspot and test its attachments or flip the quiz card. Use the pen (**Return to editing**) to continue at the current photo, angle and zoom.

### Move or change a hotspot

Select a marker you can edit, or right-click, long-press or press **Shift+F10** on it for **Edit**, **Move** or **Delete**. Confirm the target before deleting.

Inside the form, choose **Adjust position** and drag the marker. Undo or redo with the curved arrows. Apply the position with the check or tap the image to return to the form. **Update** saves the change. The × cancels the adjustment.

The menu’s **Move** command saves immediately when you click or tap a destination. A preview marker follows the pointer or touch position. Choose **Cancel move** or press Esc before placing it to cancel. Dragging the panorama or tapping outside a 2D image does not commit a move. Wait for the save to finish before switching scenes or editing again.

## Share and embed

Choose the link icon (**Share**) at the top right. Set **Image loading** (start with **Auto**) and **Start at** (**Home**, **Photo** or **View** for the current angle). Choose a **Format**.

| Format | What to do |
| --- | --- |
| URL | Select **Copy**. Paste the link into a message or use **Embed → By URL** in Google Sites. |
| Embed | Select **Copy** and paste the iframe into **Embed → Embed code** in Google Sites. Insert it and resize the frame. |
| QR | Scan the code or select **Copy URL**. QR codes are generated in the browser and never include the edit URL. |

Sharing always uses `WEB_APP_URL` and `/exec?mode=public`. Links carry neither editing rights nor a language preference. Open `/exec?mode=edit` directly for editing. The editor cannot be embedded.

Home omits `scene`, `yaw` and `pitch`. Photo selects a root image by `scene` ID. View also includes `yaw` and `pitch` for a panorama. Subfolder images cannot be resolved at startup and fall back to home. Change quality in the viewer after opening the link.

## Register and suspend editors

As the installer, open `/exec?mode=edit`, select the pen, then **More actions (…) → Manage members**. To create a group first, use **Create group**.

The standard manifest uses Drive v3. To enable [Classroom](docs/classroom-setup.md), keep Drive and all existing scopes, add Classroom v1 and the three listed scopes and authorize as the installer.

1. Select **Add by email** and enter one test address or paste several addresses separated by spaces, commas or line breaks. Alternatively, select **Add from Classroom**, choose an active class and section you teach, check names with **Show email**, then select individuals or **Select all**. If Classroom is unavailable, use the email option.
2. Select **Choose group and scope** and set both options. Use **Review additions** to review new, existing, duplicate and invalid entries. Confirm with **Register 2 editors** (for two new accounts). Imports preserve existing groups, scopes and suspensions. Use **Settings** on the individual row to change group or scope. This manual import sends no invitations, writes nothing to Classroom and never syncs withdrawals or transfers.
3. Use **Suspend** on an individual or group row to suspend editing, including saves from tabs that were already open. Use **Resume** separately for each suspension. When both are cleared, reopen the edit URL.

Editors can create hotspots, explanations, quizzes and photo or audio attachments. By default, they can move, change or delete only their own work (**Only my hotspots**). **My group** also covers work created in a group if the author and the person editing it both currently belong to that same active group. **All editors** covers work with an identifiable editor.

Only the installer can change hotspots created by the installer, carried over from a previous version, imported in bulk, missing an author or sharing a duplicate ID. The installer also manages source images and maps, scene order, the home scene, sharing settings, media folders, bulk imports and membership.

### Access and sign-in

Test registration and suspension on this same deployment in separate browsers with the installer, registered, unregistered, suspended and anonymous users. Running as the installer can leave visitor identity unavailable. The installer’s own session or a development preview alone cannot establish readiness for school use.

Editor registration has no expiration date. The edit link stays valid for the life of the deployment. If Google signs you out, sign back in with the same account and reopen the link. Legacy links with a shared key open read-only. Unidentified, unregistered or suspended users can only view the tour.

### Transfers and roster deletion

When a student transfers or leaves, normally suspend the individual. Suspension keeps the roster entry. Only the installer should remove it, and only when a retention deadline or school policy requires deletion. Test the procedure on an isolated copy with synthetic data. Never use a real roster for testing.

1. Suspend the individual first. Stop all writes, wait for pending saves and imports to finish, then make a private backup of the parent spreadsheet and related data.
2. In the parent spreadsheet’s `members` sheet, match both `memberId` and `email`. If exactly one row matches, **delete the entire row**. Clearing cells leaves a blank row that can make the roster unreadable. Preserve the header, other rows and author IDs in `hotspotOwners`.
3. Reload the roster. Before allowing writes again, verify that only the intended entry is gone and only the installer can change work whose author is now unknown. Never reassign ownership. Registering the same email again creates a new ID without restoring access to the old work.

Deleting the roster entry leaves the work, attachments and backups intact. Apply the school’s retention policy separately to the parent spreadsheet, work, attachments and backups. Remove data due for deletion and keep deleted entries out of any restored roster.

## Languages and updates

The web preference is local to your browser (`hemisphere.language`). If an embed blocks storage, your choice lasts only for that page. The spreadsheet menu uses a separate per-user setting in Apps Script. To return to English, press **文/A** again in the viewer, editor or preview. In Sheets, choose **Hemisphere → English に切り替える**.

Only the interface changes. Tour names, labels, descriptions, links, quiz questions and answers, photos, file names and recordings stay as the author supplied them. For a bilingual tour, write both versions yourself. Switching languages leaves the view, drafts, playback and shared cells intact.

- **Upgrading an older project?** Rename the three HTML files to `Index`, `Styles` and `App` in Apps Script. Replace their contents and `Code.gs` together. If Japanese is installed, update `Ja.gs` with `Ja.js` from the same release. The diagnostic page is now in `Code.gs`, so you can remove the old `delivery-lab` and `progressive-client` files after checking the updated project.
- **Add Japanese** by copying `Ja.js` from the matching release into `Ja.gs` in the same project. **Remove Japanese** by deleting only `Ja.gs` from that project. Keep the five base files.
- **After either change**, save, reopen the spreadsheet and update the existing web app under **Deploy → Manage deployments → Edit → New version → Deploy**. Reload the web app. Without a valid pack both interfaces open in English, even with a saved `ja` preference. No language selector appears. Reinstalling the pack can restore the saved choice.
- **Verify a fresh local copy** containing the five or six files with `npm run verify:gas -- <dir> --pack=none` or `npm run verify:gas -- <dir> --pack=ja`. Replace `<dir>` with the copy’s directory, using `.js` for script files. If PowerShell’s `npm.ps1` drops `--`, use `npm.cmd run verify:gas -- <dir> --pack=none` or `npm.cmd run verify:gas -- <dir> --pack=ja`. See the [pack and translation guide](docs/localization/README.md).

### Existing tours

**Before updating**, stop writes and make a private backup. On an isolated copy, check that `config` (A:C) and the bulk input sheet (A:H) use the standard English or Japanese headers in order. Notes to the right of those columns do not block attachments or imports. If custom headers, a blank header row or reordered columns prevent Hemisphere from identifying the layout, it stops without overwriting those columns.

For tours predating member-based editing, follow the [migration guide](docs/member-migration.md). Choose **Hemisphere → Inspect before migration (read only)**. Verify the counts, retire or update every old deployment and confirm that neither old links nor previously opened tabs can save. Only then choose **Migrate an existing tour or resume migration**. Resume with the same installer, parent and script. Keep old deployments offline and do not switch over until verified.

New `config`, `info` and bulk input sheets have English headers. Existing Japanese sheets can coexist with them. Keep headers, column order, IDs and tab names (including `シート1`) intact. The `scenes` headers stay unchanged. Before reverting code, verify on an isolated copy that it understands English headers, `done` and member permissions. Never connect incompatible code to a new-format sheet. Restore matching data and code privately if necessary.

## Photos and audio

### Manage scenes

In folder mode the installer can choose **Upload photos** in the photo list. For a map choose **2D map**. If access ends during a batch, compare the completed count with Drive and the list before retrying only missing files.

Right-click a photo in the list for **Scene settings** to save **Name**, **Type** and **North offset** together. You can also choose **Set as home**, **View properties** or **Delete photo**. A scene with saved hotspots cannot change between 360° and 2D because the coordinates differ. Renaming preserves the original extension.

Supported image extensions (jpg/jpeg/png/gif/webp) are hidden in the scene list, settings dialog, photo and jump selectors, and jump tooltips. The formal Drive name and the `scenes` value keep their extension, and "View properties" displays that formal name.

A Drive name beginning with `=` is stored in `scenes` as literal display-name text, never as a spreadsheet formula.

### 2D maps

- The `2D` / `360` type in `scenes` is the authoritative display setting.
- Only an unregistered Drive image uses `[2D]` in its filename during first sync. Adding or removing the tag later does not change its stored type, and existing tags are not removed.
- Selecting **2D map** during upload writes `2D` directly to `scenes`. It no longer adds a `[2D]` filename prefix.
- Hotspots (labels, descriptions, links, jump targets, etc.) work the same way in 2D mode.

### Home scene

- The home flag in `scenes` is authoritative and is normalized to at most one root-folder image.
- Only an unregistered image uses `[HOME]` as a first-sync migration candidate. Renaming an already registered file does not change its home flag or remove the tag.
- Selection priority is an existing valid home, the first newly registered `[HOME]` image, then the first image by scene order.

### Marker compatibility

- Shape IDs: circle / square / diamond (legacy `star` values are read as `circle`)
- Color IDs: blue / cyan / teal / green / lime / yellow / orange / red / pink / purple / gray / white
- Icon IDs (new selections): info / photo / audio / link / wifi / quiz / eye / warning / flag / animal / leaf / flower / historic

Legacy `star` data falls back only while reading and restoring the editor. Loading does not rewrite the sheet automatically or replace localStorage values. Saving an edited legacy marker may store `circle`. Legacy `video` values are hidden from new selections, but existing markers keep their original value and SVG while viewing, editing, and saving. `audio` is available as a normal new selection, but audio attachments remain independent and never overwrite the icon selected by the user. The `video` and `audio` icons do not add media behavior by themselves. `quiz` remains the only icon with special flip-card behavior.

### Hotspot audio

- Each hotspot has zero or one audio attachment. Selecting a new source replaces the previous clip. You can combine audio with photos, descriptions and links. Jump hotspots cannot carry audio.
- Inputs may be M4A, MP3, or WAV. Five minutes / 50 MB or less is recommended. Files over ten minutes or 200 MB and audio with three or more channels are rejected.
- The trim range is 0.5–120 seconds (up to 30 seconds initially). Gain may be AUTO with a -20 / -18 / -16 dBFS target, or manual within ±6 dB.
- Output is `audio/mpeg`, 48 kHz, 192 kbps CBR. An encoded MP3 over 4 MiB cannot be attached.
- Loading, waveform display, preview, editing, and MP3 encoding happen only in the browser. The result panel’s **Attach audio** button returns the MP3 to the hotspot form, where it remains client-only until Save. Hemisphere does not show an MP3 download action.
- Closing the audio editor with its top-right button or Escape discards only the unconfirmed audio edit and preserves an attachment already pending in the form. Existing audio can be kept, replaced or removed explicitly. A connection failure leaves the open form and pending attachment intact. Losing editing access discards unsaved input and pending audio.
- The form shows “Attached audio” for saved media and “Audio ready to attach” for pending media. Internal Drive names containing timestamps or UUIDs are never shown in the public details panel or editor form.
- The public details panel renders a `preload="none"` player and “Preparing audio…” immediately, then lazily requests an association-validated Base64 Data URI through GAS. Playback never starts automatically.
- On PCs, a short sustained hover or keyboard focus starts prefetching. Requests for the same identity share one in-flight operation and a small bounded cache. Scene changes stop playback, close the details panel, and invalidate stale responses.
- Audio is stored in `Hemisphere Hotspot/audio`. Replacement, removal, and hotspot deletion clean up only unreferenced files inside that authoritative folder.
- Large or long sources are constrained by device memory, GAS request/execution limits, and Drive capacity. Trim more aggressively or convert to a smaller source before retrying.
- Mediabunny and `@mediabunny/mp3-encoder` are pinned to 1.50.8. See [Third-party software](#third-party-software) for licenses.

### Hotspot attachment folder

The installer’s **Hotspot folder** button in edit mode opens the following root beside the container spreadsheet. Attachment folders are kept outside `IMAGE_DRIVE_URL` and excluded from scene listing, public subfolder traversal, scene registration, and scene deletion.

```text
Hemisphere Hotspot
├── photos
└── audio
```

Setup/update, the first photo or audio save, and opening the folder all use the same structure manager. When the saved IDs identify legacy photo or audio folders, the folders themselves are moved and renamed, preserving child-folder IDs, file IDs, and all photo/audio IDs in `info`. A failed transaction restores prior names and parents and trashes only newly created empty folders where possible. If full rollback fails, processing stops with an administrator-review structure error. Same-name folders are never adopted or merged by name alone.

## Bulk input

In folder mode the installer can create hotspots from a separate spreadsheet. Only the installer can edit imported hotspots.

1. In the parent, choose **Hemisphere → Create a bulk input spreadsheet**. It creates a spreadsheet only if `STUDENT_SHEET_ID` is unset in Script Properties. An existing valid ID is reused. `STUDENT_SHEET_URL` in `config` is a display copy and cannot redirect imports.
2. Choose **Refresh bulk input dropdowns** (or **More actions → Refresh spreadsheet lists** in the editor) to refresh B, F and G. Enter one hotspot per row under the headers in `シート1`.
3. Choose **Import bulk input rows** (or **More actions → Import from spreadsheet**). Check imported and skipped counts. Missing or ambiguous image names and missing ordinary labels leave rows pending. A jump may have a blank label. Reposition imported markers from their initial pitch and yaw of zero.

| Column | Content |
| ------ | ------- |
| A | No. (row number, optional) |
| B | Target scene (image name) |
| C | Label |
| D | Description |
| E | Link URL |
| F | Photo (image name in the same folder) |
| G | Jump to (image name) |
| H | Status. Imports skip rows marked `済` or `done`. The check for `done` ignores surrounding spaces and letter case, including `Done` and `DONE`. New imports write `done` on English sheets and `済` on Japanese sheets. |

## Spreadsheet reference

The private `members` sheet stores editor IDs, emails, groups, scopes and suspensions. `groups` stores group IDs, names and suspensions. `hotspotOwners` records the hotspot ID, author ID and group at creation. Use member management for routine changes and leave ownership records intact. Only the installer may [delete a roster entry](#transfers-and-roster-deletion) or [repair a damaged roster](docs/hotspot-edit-session-recovery.md#設置者もメンバー管理を開けないとき).

### config sheet (settings)

| Column | Content |
| ------ | ------- |
| A | Setting key (e.g. `IMAGE_DRIVE_URL`) |
| B | Value (Google Drive file or folder URL. Folders support subfolders and multiple images) |
| C | Description |

Other existing settings follow these four keys.

1. `IMAGE_DRIVE_URL`
2. `HOTSPOT_FOLDER_URL`
3. `STUDENT_SHEET_URL`
4. `WEB_APP_URL`

`HOTSPOT_FOLDER_URL` is the display-only URL of the authoritative root. The script reads these IDs from Script Properties. `HOTSPOT_FOLDER_ID` identifies `Hemisphere Hotspot`, `HOTSPOT_PHOTO_FOLDER_ID` identifies its direct `photos` child, and `HOTSPOT_AUDIO_FOLDER_ID` identifies its direct `audio` child. If absent, all three folders are created lazily on the first attachment save or folder-open action. Legacy `HOTSPOT_PHOTO_FOLDER_URL` and `HOTSPOT_AUDIO_FOLDER_URL` rows are removed only after a successful migration and only when blank or verified to reference the authoritative child. Unexpected values remain with a warning.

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

Legacy `NORTH_<Drive file ID>` config rows are migrated when setup is re-run. Numeric values and `NONE` rows are removed only after equivalent scenes values are verified. Invalid values, failed migrations, and conflicts with manual values remain in config.

In folder mode, images in the folder currently being viewed are matched to `scenes` by Drive file ID. Only unregistered images are batch-added at the end of that folder's order. Filename tags never overwrite type, home, order, or northOffset on existing rows. A missing Drive listing entry is not treated as deletion, and sync never changes `info`.

Public northOffset extraction is allowed only for an existing `scenes` row whose parent is under the configured root, whose type is explicitly `360`, and whose Drive MIME type is JPEG. Unregistered, root-outside, `2D`, and non-JPEG targets return `null` without reading the Drive Blob/XMP or creating a scene row. Single-image mode allows only the exact file configured in `IMAGE_DRIVE_URL`. `2D` display never consumes a stored northOffset.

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
| J | Icon (one of thirteen current values, including `audio`, with `video` supported for legacy data) |
| K | Photo ID (Google Drive file ID, optional) |
| L | Jump-to ID (target scene image ID for scene transitions, optional) |
| M | Hotspot ID |
| N | Audio ID (one optional MP3 file ID in `Hemisphere Hotspot/audio`) |

The `info` sheet is also auto-created on the first run of `saveHotspot`.
Repairing the exact legacy 13-column schema adds only column N. Existing hotspot IDs in column M stay in place and are never regenerated. Migration to membership-based editing does not perform this repair. Processing stops on unknown column layouts. Bulk input creates hotspots without audio and does not overwrite audio IDs on existing rows.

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
| Home button not shown | Must be in folder mode (folder URL in `IMAGE_DRIVE_URL`). Check that at least one image exists |

### If a save fails

The server checks access again on each write. If it recognizes the same account but a check of the parent spreadsheet, its sharing settings or the roster fails temporarily, the server rejects the write and the open form keeps your input. Wait briefly and try again. If the hotspot was deleted or is outside your scope, the form also keeps your input. Any move in progress is canceled and you return to normal editing. Check the hotspot and your editing scope.

If your account changes, your identity becomes unavailable or your access is suspended, the editor discards unsent input, including a separate draft started while another save was pending. A save already sent may have succeeded. Saves are never retried automatically. [Check the saved result](docs/hotspot-edit-session-recovery.md) before retrying, including after a connection failure.

### Image delivery and caching

- `delivery=auto` tries Drive first and falls back to Base64 on failure or timeout. `delivery=direct` is fastest when viewers have access and the browser supports the unofficial Drive image endpoint. If it fails, select **Retry in compatibility mode**. `delivery=base64` starts in compatibility mode. Apps Script still needs access to the image.
- Folder listings joined with `scenes` are cached on the server for up to five minutes. Edits, new registrations, home normalization and north offset changes invalidate the affected cache. The public viewer can also cache hotspots for repeat visits on the same page.
- Reloading the page may reuse the server cache. To see files added directly in Drive, select **Refresh photo list** and reopen the subfolder if applicable. This refreshes one folder at a time. [Cache behavior](docs/loading-performance-followup.md)
- In **Fast loading**, hovering over or focusing a photo card or a read-only jump for 180 ms can prefetch one image. Editing, **High quality**, data saver and 2G disable that prefetch. Only the installer’s edit view saves missing thumbnails to `Hemisphere Hotspot/thumbnail`. [Photo list measurements](docs/tour-editor-results.md)
- For comparisons, `hotspotPrefetch=0` disables jump and automatic attachment prefetching, `metadataPrefetch=0` disables background metadata scans and `mediaWarmup=0` disables cross-scene attachment reuse and parallel prefetching. See [jump destinations](docs/hotspot-prefetch-performance.md) and [attachments](docs/hotspot-media-revisit-performance.md).

### Drive changes and partial saves

- A file missing from a Drive listing is never enough to delete its `scenes` row or `info` hotspots. Those rows are removed only after an explicit edit-mode delete successfully trashes the Drive file.
- If Drive upload succeeds but `scenes` registration fails, the Drive file is retained and the UI reports partial success. A later folder sync can register it.
- Rename updates Drive before `scenes`. A post-Drive failure is reported and a later sync repairs the display name using the Drive update timestamp.
- If cleanup after a successful explicit Drive delete fails, the UI reports which downstream data may remain.
- If only cache invalidation fails after Drive and sheet updates, the completed stages remain successful and the UI reports partial success.
- When a Drive file moves between folders, sync updates the parent ID on the same `scenes` row and invalidates both the previous and current parent caches without duplicates. Cache-only failures keep the completed sheet update and return a warning with the affected folder IDs in logs.
- Scene properties require installer access because the API returns Drive URLs and media metadata. Direct calls from normal, public, or internal views are rejected.

## Development

- **Pannellum** 2.5.6 — 360° panorama viewer (CDN: jsDelivr)
- **Google Apps Script (GAS)** — backend & data storage (V8 runtime)
- **Google Sheets** — stores config and hotspot data
- **Google Drive** — stores 360° images and photos (accessed via DriveApp & Drive API v3)
- **Mediabunny / @mediabunny/mp3-encoder** 1.50.8 — in-browser audio decoding and MP3 encoding, bundled as pinned GAS HTML

- [`README.md`](README.md) is the English guide. [`README.ja.md`](README.ja.md) is its Japanese translation.
- Edit `src/server/`, `src/client/`, `src/diagnostics/` and `src/i18n/`. The build generates `Code.js`, `App.html` and the optional `Ja.js`. The other two HTML files and `appsscript.json` live at the root. Keep `docs/`, `tests/`, `scripts/`, `src/` and `vendor/` out of uploads.
- Run `npm ci` and `npm run check`. For the local harness run `npm run preview:ui`, then open `http://127.0.0.1:4173/?mode=public&pack=ja` or use `pack=none`. Stop the preview before browser tests. These pack parameters are for local tests only.
- See [development and tests](docs/DEVELOPMENT.md), the [GAS workflow](docs/codex-gas-workflow.md) for [clasp](https://github.com/google/clasp), [delivery comparisons](docs/google-progressive-delivery.md) and [profiling](docs/image-delivery-profile.md).

See [what changed in v4.0.0](docs/releases/v4.0.0.md), the [v3.0.0 notes](docs/releases/v3.0.0.md) and [all releases](https://github.com/takikomirice/360viewer-Hemisphere/releases). Use the [migration guide](docs/member-migration.md) to switch existing tours to membership-based editing.

## Licenses

This project is distributed under the [MIT License](LICENSE).

The example tour uses [Poly Haven](https://polyhaven.com/) CC0 panoramas, including [Bellapais Abbey Cloister](https://polyhaven.com/a/bellapais_abbey_cloister). The [bundled source list](docs/mockups/tour/preview.htm#L286-L295) identifies each panorama by filename.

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

The MP3 extension bundles a WebAssembly build of the LAME MP3 Encoder. LAME is licensed under the GNU Lesser General Public License (LGPL). Project information is available at <https://lame.sourceforge.io/>.

The audio vendor bundle in `App.html` and the license texts in `vendor/` are synchronized from the official packages by `scripts/sync-audio-vendor.js`. The package MPL-2.0 license texts are retained in `vendor/`.
