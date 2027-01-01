# Hemisphere

[English](README.md) | [日本語](README.ja.md)

Turn 360° photos and 2D maps in Google Drive into a tour you can share by link, QR code or Google Sites. Add notes, photos, audio and quizzes to any spot, then preview the tour without losing your place.

![A panorama with the photo strip open along the bottom](docs/images/readme/en/viewer.webp)

[Download the Apps Script ZIP](https://github.com/takikomirice/360viewer-Hemisphere/releases/download/v4.0.1/Hemisphere-v4.0.1-gas.zip) · [User guide](docs/guide.md) · [Release notes](docs/releases/v4.0.1.md)

## Quick start

**New tours only.** For an existing tour, [check the migration steps first](#existing-tours).

**School rollout is on hold.** Use sample images and test accounts in an isolated project. Keep real rosters out until you have verified user identity, authorization, retirement of old deployments and rejection of saves from old or suspended sessions.

### 1. Prepare your photos and spreadsheet

Put an equirectangular panorama in a dedicated Google Drive folder and copy the folder link. A file link works for a single panorama. Use a folder for multiple scenes, 2D maps or uploads. Share images only with the intended viewers.

Create a [spreadsheet](https://sheets.google.com) outside shared drives and image folders. Keep the spreadsheet, its bound script and backups private to the installer. Open **Extensions → Apps Script**.

### 2. Copy the files

Use the **five English files** from one release. The optional Japanese pack brings the total to **six files**.

| File | In Apps Script |
| --- | --- |
| [`Code.js`](Code.js) | Paste into `Code.gs`. |
| [`Index.html`](Index.html), [`Styles.html`](Styles.html), [`App.html`](App.html) | Create three HTML files named `Index`, `Styles` and `App`. Match capitalization and paste each file’s contents. |
| [`appsscript.json`](appsscript.json) | Show the manifest in **Project Settings** and replace its contents. |
| [`Ja.js`](Ja.js) (optional) | Add a script named `Ja.gs` for Japanese. |

Save the project and reopen the spreadsheet. Choose **Hemisphere → Set up or update** and authorize as the installer. In `config`, paste the Drive link next to `IMAGE_DRIVE_URL` (B2).

### 3. Deploy and open the tour

In Apps Script, choose **Deploy → New deployment → Web app**. Run as **Me** and restrict access to the approved audience. The supplied `ANYONE_ANONYMOUS` setting includes anonymous visitors.

Paste the HTTPS URL ending in `/exec` into `WEB_APP_URL` in `config`, without query parameters.

- **View** with `/exec?mode=public`.
- **Edit** with `/exec?mode=edit` while signed in as the installer. If the app cannot identify the visitor, the tour stays read-only.

## Make your first stop

1. Select the pen, then **+** and a point in the image.
2. Add a description, attach a photo or audio clip, create a quiz, or link to another scene. Save with the check mark.
3. Select the eye to preview. Use the pen to return to the same view.
4. Open **Share** to copy a viewing link, get a QR code or embed the tour in Google Sites.

The interface starts in English. With the Japanese pack installed, use **文/A** at the top right. In Sheets, choose **Hemisphere → Switch to 日本語** separately. Tour content stays in the language you wrote it in.

## Existing tours

**Back up before upgrading.** Version 4 uses individual accounts. Old shared edit links open read-only in v4. Stop writes, test on a private copy and verify that all old deployments and open tabs can no longer save before migrating. [Upgrade and migration instructions](docs/guide.md#existing-tours)

## Find a guide

- [Viewing, mobile controls and editing](docs/guide.md#explore-the-tour) · [Photos and audio](docs/guide.md#photos-and-audio) · [Sharing](docs/guide.md#share-and-embed)
- [Editors, groups and Classroom](docs/guide.md#register-and-suspend-editors) · [Bulk input](docs/guide.md#bulk-input) · [Sheet reference](docs/guide.md#spreadsheet-reference)
- [Troubleshooting](docs/guide.md#troubleshooting) · [Language packs](docs/localization/README.md) · [Development](docs/guide.md#development)

[`README.md`](README.md) is the English guide. [`README.ja.md`](README.ja.md) is its Japanese translation.

## License

[MIT](LICENSE). Hemisphere uses Pannellum, Mediabunny 1.50.8, Mediabunny MP3 Encoder 1.50.8 (MPL-2.0) and LAME 3.100 (LGPL). [Third-party notices and sample photo credits](docs/guide.md#licenses)
