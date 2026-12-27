# R2 Upload for the blog

Open [R2 Upload](https://www.varunks.xyz/r2) and sign in with Cloudflare. The Remix route is a small, script-free entry point. The private app runs at `/web/` on the existing Access-protected Worker. The gallery, transfer code, and dependencies stay out of the rest of the blog.

## Deployment

The blog deploys from its production Git branch. The Worker needs its own deployment when files in this directory change. Run the following from this directory with Node 24 and Chrome installed.

```sh
npm ci
npm test
export ANDROID="$HOME/Documents/ChatGPT/upload to s3"
npm run deploy -- --dry-run
npm run activate
```

The last command signs Wrangler in and deploys. With an active Wrangler session use `npm run deploy`. The deployment script reads the Android project's `cloudflare/src/index.js` and local `cloudflare/wrangler.jsonc` (JSON syntax). It adds a static asset binding and delegates the existing Android API routes to the original Worker. Keep the Access policy covering **all** traffic, the R2 binding, and the existing Worker secrets. Deploying from the Android project alone removes the web routes. Generated deployment files and account configuration are ignored by Git.

After deployment, check that an unauthenticated browser is sent to Access. Sign in with the same account as Android. Verify a gallery image, upload a test file and a renamed copy, then refresh Android and confirm one item. Check seeking with a video, and verify that signing out returns to Access. The automated tests use isolated local files and simulated storage responses, so they do not change the private bucket.

## Browser behavior

- The browser asks for confirmation when leaving, reloading or closing the tab during active transfers, share preparation, gallery sync or folder scans. The browser supplies the wording and may skip the prompt before the first interaction or on mobile. Idle schedules do not trigger a prompt.
- Leave the tab open. Browsers may suspend background work. Reloading discards the manual queue and prepared shares. Automatic uploads retain multipart checkpoints. The first tab controls the folder schedule.
- Use a desktop browser with the File System Access API for folder scans and optional local deletion. Deletion starts off. A new upload must pass remote size, hash metadata and attempt checks plus a fresh local checksum before deletion. Duplicates stay on the device. Read-only selections, including drag and drop, stay in place.
- Wi-Fi only is the default. If the browser hides the network type, choose **Any network** to allow transfers. Unknown connections count toward the mobile limit. Roaming, Data Saver, battery, notifications, sharing, codecs, and haptics depend on browser support. A download fallback is available for sharing.
- The Worker reads files from the same private R2 binding as the gallery after checking the signed-in account prefix. Writes use temporary per-account credentials. The web app switches to 32 MiB parts above 95 MB. A service worker supplies 1 MiB media ranges with a 16 MiB memory cache. Native range playback is the fallback.
- DNGs with a single embedded JPEG preview open using version-checked range reads. Saving or sharing still fetches the original RAW file.
- Each account has a separate IndexedDB gallery, cache, and automatic upload state. Browser storage is subject to quota and eviction. An expired session hides the gallery. After Cloudflare verifies the account again, its cached files appear during the background refresh. Explicit sign-out disables scanning and invalidates the listing. Remove site data to erase local copies and folder permissions. Cache controls never delete bucket objects.
