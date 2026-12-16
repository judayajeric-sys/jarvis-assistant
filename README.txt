# JARVIS remake — Android-first starter

This is a fresh voice-first starter for your JARVIS project.

## What works immediately
- Blue holographic-style interface.
- Type messages and use Google Search.
- Browser speech input (where supported) and built-in spoken replies.
- Conversation history stored locally in this browser.
- Installable PWA shell on an HTTPS website.

## What needs setup
The Jacob L. ElevenLabs voice and real AI replies need a private backend. The included `server/` folder is a starter Node server:
- Gemini API key powers `/api/chat`.
- ElevenLabs API key powers `/api/tts`.
- The ElevenLabs voice ID is already set to `tF1R1MgMSoEOSq7PYN8r`.

Provider availability, quotas, and pricing can change. Check the provider's current terms and usage limits. Do not put API keys in `index.html`, GitHub Pages, screenshots, or chat messages.

## Important limitations
- This PWA can listen repeatedly while the page is open, but Android/browser may pause the microphone when the app is minimized or the screen locks.
- This is not a native always-on Android background assistant. That would require a separate Android app and additional permissions.
- Alarms are not included in this starter; reliable background alarms should use Android's native alarm/notification APIs.
- Local conversation history is stored in the browser on this device. It is not automatically synced or used to train a model.

## Deploy the front end
1. Create or open a GitHub repository.
2. Upload `index.html`, `manifest.webmanifest`, and `sw.js` to the repository root.
3. In GitHub, open Settings → Pages and publish from the `main` branch, root folder.
4. Open the published HTTPS site in Chrome on Android.
5. Use Chrome menu → Add to Home screen / Install app.

## Connect the optional backend
1. Deploy the `server/` folder to a Node.js hosting provider that supports environment variables and outbound HTTPS requests.
2. Set environment variables on the host:
   - `GEMINI_API_KEY` = your Gemini API key
   - `ELEVENLABS_API_KEY` = your ElevenLabs API key
   - `ELEVENLABS_VOICE_ID` = `tF1R1MgMSoEOSq7PYN8r`
3. Start command: `npm start`
4. Copy the backend's HTTPS base URL.
5. In JARVIS → Connection Settings, paste that backend URL and save.

Never send your keys to anyone. If you are under 18, ask a parent/guardian to help review provider account requirements and billing settings before creating accounts or enabling paid features.
