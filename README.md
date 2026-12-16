# J.A.R.V.I.S. Android starter (PWA icon fix)
Upload the contents of this folder to the root of your existing `jarvis-assistant` GitHub repository, replacing the old `manifest.json` and `sw.js` and adding the two PNG files inside `icons/`.
Then wait for GitHub Pages to redeploy. In Chrome, open the site, use **Site controls** > **Storage** > clear site data (or open the site in a fresh tab after clearing cached data), reload, then check the menu for **Install app**. If Chrome still offers only **Create shortcut**, use that as a home-screen launcher.
This is still a starter PWA: local notes, Google Search, voice features where supported, and a foreground page timer alarm. It does not include an AI backend or reliable background alarms. Never put API keys or passwords in a public repo.
