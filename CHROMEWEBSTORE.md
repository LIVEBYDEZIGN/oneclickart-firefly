# Chrome Web Store Listing — ONECLICKART.ai - Firefly

> **This file is your single source of truth for the CWS submission dashboard.**
> Copy-paste directly into each field. Do NOT include this file in your submission ZIP.

---

## Extension Details

| Field | Value |
|-------|-------|
| **Extension Name** | ONECLICKART.ai - Firefly |
| **Version** | 1.0.1 |
| **Category** | Productivity |
| **Language** | English |
| **Last Updated** | July 30, 2026 |

---

## Store Listing Copy

### Short Description (≤ 132 chars)
```
Batch-generate images on Adobe Firefly: upload prompts, auto-download results, track progress, and publish to Google Drive.
```

### Full Description (≤ 16,000 chars — paste this into the CWS dashboard)
```
ONECLICKART.ai – Firefly is a productivity extension that automates repetitive content generation on Adobe Firefly. Instead of typing each prompt manually and downloading results one at a time, you upload a list of prompts, hit Start, and the extension handles the rest.

— WHAT IT DOES —

Batch Generation
Upload dozens or hundreds of prompts from a .txt or .csv file (one prompt per line), or type them directly in the sidebar. The extension enters each prompt into Adobe Firefly, waits for the generation to complete, and moves to the next — automatically.

Auto-Download with Smart Naming
Every generated image is automatically downloaded and given a meaningful filename derived from the prompt text. Files are organized into a base folder (e.g. "Firefly_Images/") in your Downloads directory.

Real-Time Progress Monitoring
A live progress bar shows how many prompts have completed, succeeded, or failed. An activity log records each step with timestamps so you can review exactly what happened.

Pause / Resume / Cancel
You have full control at any time. Pause to check results, resume where you left off, or cancel the batch entirely.

Reference Images
Attach up to 4 reference images to guide Firefly's style for the entire batch.

Optional Google Drive Upload
Connect your Google Drive and click Publish to upload the generated image directly to a folder of your choice — no manual steps required.

Timing Control
Set a custom delay (in seconds) between generations to pace the automation and stay within Firefly's generation speed.

— HOW TO USE —
1. Go to firefly.adobe.com and make sure you are logged into your Adobe account.
2. Click the ONECLICKART.ai extension icon in the Chrome toolbar — the sidebar opens.
3. Type your prompts (one per line) or upload a .txt/.csv file.
4. Optionally: add reference images, adjust timing, connect Google Drive.
5. Click ▶️ Start Generation and monitor progress in real time.
6. Find your generated images in the Downloads/Firefly_Images/ folder.

— REQUIREMENTS —
• Active Adobe Firefly account (free or paid)
• Chrome 114 or later
• Extension only works on firefly.adobe.com

— PRIVACY —
All data stays on your device. No personal information is collected or transmitted to the developer. See the full privacy policy for details.
```

---

## Permissions Justification

Fill these in on the CWS Developer Dashboard → "Permissions" section.

| Permission | Justification |
|------------|---------------|
| `activeTab` | Detects whether the user's active tab is on firefly.adobe.com before opening the sidebar. |
| `tabs` | Reads the tab URL to verify the user is on firefly.adobe.com before injecting the automation script and starting a batch. |
| `storage` | Saves user settings (timing, folder name, auto-retry), prompts, and the optional Google OAuth token in chrome.storage.local on the user's device. Nothing is transmitted externally. |
| `downloads` | Intercepts file downloads from Adobe Firefly to rename them based on the prompt text and organize them into user-configured folders. Without this permission the extension cannot control download filenames. |
| `scripting` | Injects the automation content script into the Adobe Firefly page to enter prompts, trigger generation, and monitor completion status on behalf of the user. |
| `sidePanel` | Displays the extension's control UI as a Chrome side panel alongside the Firefly page. |
| `identity` | Used exclusively for the optional Google Drive upload feature. When the user clicks "Connect Google Drive", this permission is used to launch a Google OAuth flow so the user can authorize the extension to upload files to their own Drive. |

| Host Permission | Justification |
|----------------|---------------|
| `*://firefly.adobe.com/*` | The extension exclusively automates Adobe Firefly and only injects scripts on this domain. No other domains are accessed. |
| `https://www.googleapis.com/*` | Used only when the user activates the optional Google Drive upload feature. Uploads generated images to the user's Google Drive using the drive.file scope. |

---

## Privacy & Data Use Disclosure

Fill in the CWS "Privacy practices" disclosure form as follows:

| Question | Answer |
|----------|--------|
| Does your extension collect or use personal data? | No |
| Does your extension use any user data for advertising? | No |
| Does your extension transmit data to a remote server? | No (all data stays in chrome.storage.local) |
| Does your extension use chrome.storage.sync? | No (uses .local only) |
| Does your extension use identity/OAuth? | Yes — optional Google Drive feature only |

**Privacy Policy URL:** `https://livebydezign.github.io/oneclickart-firefly/`

> ⚠️ You MUST host privacy-policy.html on a live public URL before submitting.
> Recommended: Push to GitHub Pages (e.g. https://yourusername.github.io/firefly-privacy/)

---

## Graphics Checklist

| Asset | Size | Status |
|-------|------|--------|
| Extension icon | 128×128 PNG | ✅ assets/icons/icon128.png |
| Screenshot 1 | 1280×800 or 640×400 | ❌ **NEED TO CREATE** |
| Small promo tile | 440×280 PNG | ❌ Optional but recommended |

**Screenshot guidance:**
- Show the sidebar open on firefly.adobe.com with prompts loaded and progress running
- Use 1280×800 pixels
- Should clearly show: the sidebar UI, a Firefly page in the background, and visible prompts/progress

---

## Version History

| Version | Date | Changes |
|---------|------|---------|
| 1.0.1 | 2026-07-30 | Fixed icon sizes (16px, 48px), added tabs permission, fixed side panel open trigger conflict |
| 1.0.0 | Initial release | — |

---

## Single Purpose Statement

> "Automates batch prompt submission and image downloading on Adobe Firefly (firefly.adobe.com)."

---

## Pre-Submit Final Checklist

- [x] manifest_version: 3
- [x] Icons at correct pixel dimensions (16, 48, 128)
- [x] "tabs" permission declared — tab.url is read in background.js
- [x] Side panel has explicit open trigger (action.onClicked)
- [x] No eval() or remote code
- [x] All chrome.* calls use async/await
- [x] service worker stores NO state in variables — uses chrome.storage
- [x] No inline scripts or handlers in HTML
- [x] Description ≤ 132 chars
- [x] No junk files (.DS_Store, .broken, .backup) in ZIP
- [ ] Privacy policy URL is live and accessible
- [ ] At least 1 screenshot at 1280×800
- [ ] ZIP created with package-extension.sh (excludes README, CHROMEWEBSTORE.md, etc.)
