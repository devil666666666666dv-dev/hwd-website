# HWD Interior Design

Netlify + Decap CMS. Build with `node build.mjs`; publish `dist`.

Editable content: `site.json`. Uploaded photos: `uploads/`. CMS: `/admin/`, GitHub account required. Only repository users with push access can publish edits.

OAuth must be configured in Netlify before the CMS can log in. Do not store secrets in this repository.

The pinned CMS vendor archive contains the official Decap CMS 3.18.0 distribution and its license notices; the build verifies its SHA-256 integrity and copies assets to the published admin directory.
