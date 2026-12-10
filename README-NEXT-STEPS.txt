IPTV SITE - NEXT STEPS

1. Extract iptv-site.zip on your computer.
2. Keep the folder structure exactly as provided.
3. Before deploying, test the playlist endpoint:
   https://f.acc-mail-sani.workers.dev/
   It should return M3U text beginning with #EXTM3U.
4. Create a GitHub repository and upload the CONTENTS of the iptv-site folder.
   index.html and the functions folder must be at the repository root.
5. In Cloudflare, open Workers & Pages > Create application > Pages > Connect to Git.
6. Select your repository.
7. For this plain HTML/CSS/JavaScript project, use:
   Framework preset: None
   Build command: leave empty
   Build output directory: .
   Root directory: /
8. Deploy. Cloudflare Pages should publish index.html and deploy functions/api/playlist.js.
9. Open the deployed website and test category loading.

IMPORTANT LIMITATIONS / TESTING NOTES

- This is the code supplied in the conversation packaged into files. It has not been tested against your live playlist or actual channels.
- The browser's direct playlist fetch may fail because of CORS. The app then tries /api/playlist, provided the Cloudflare Pages Function deploys successfully.
- The proxy only fetches the playlist. It does not proxy video streams or bypass provider CORS, authentication, geo-restrictions or DRM.
- ClearKey keys embedded in a public M3U playlist and parsed in browser JavaScript are visible to visitors inspecting the page/network. Do not treat them as secret.
- Playback depends on each stream's format, CORS policy, authorization, encryption scheme and browser/device support.
- Shaka Player's exact DRM configuration and current API compatibility should be verified against the official documentation before relying on production playback.
- Test a non-DRM stream and an authorized ClearKey test stream separately.
- If the live playlist contains sensitive keys, do not post the playlist publicly or share real keys in support requests.
