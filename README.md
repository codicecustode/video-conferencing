# Relay

Relay is a browser-based workspace for one-to-one video calls. Call a contact by name, record the conversation as audio, and use the transcript to review commitments or ask a follow-up question.

![Relay call studio showing an online contact, the video stage, and call controls](docs/images/relay-call-studio.webp)

## Run locally

Use Node.js 22 or newer with npm. From the project directory, run:

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000/) and enter a display name. To try both sides of a call on one computer, join from a second browser profile or private window under a different name.

1. Choose an online contact and click **Call**. The recipient sees the caller’s name and can accept or decline. Select **Enable ringtone** if the browser needs an interaction before playing sound.
2. After acceptance, allow camera and microphone access. Click or tap the small video preview to switch who appears on your main stage. Each participant controls their own layout.
3. Use **End call** to hang up. The other participant sees who ended the call, and the contacts list updates when someone goes offline.

## Recording and meeting AI

Video calls work without an API key. To enable recording and AI features, create a key for a Groq Free Plan organization, put it in a `.env` file beside `server.js`, and restart Relay. Keep the key on the server. [Groq API keys](https://console.groq.com/keys) · [Free-plan usage limits](https://console.groq.com/docs/rate-limits)

```dotenv
GROQ_API_KEY=your_groq_key_here
```

| Action | What happens |
| --- | --- |
| **Record** | Captures both participants’ audio in the browser. The other participant sees when recording starts, pauses, resumes, or stops. If recording is unavailable, Relay explains why. |
| **Download audio** | Saves the completed recording to your device. |
| **Transcribe** | Sends the audio through the Relay server to Groq’s Whisper Large V3 Turbo. The transcript unlocks the meeting assistant. |
| **Find action items** | Suggests tasks with supporting transcript excerpts. Review the owner and due date, then keep, edit, or dismiss each suggestion. |
| **Ask by voice** | Records a short question until you choose **Finish question** or one minute elapses. Relay transcribes it, asks GPT-OSS 20B on Groq to answer from the meeting transcript, and reads the reply aloud when browser speech playback is available. You can also type a question. |

A configured key enables the recording control. Groq validates the key and applies the account’s quota when Relay makes an AI request. Reviewed action items stay in the current page session.

## Deployment

Serve Relay over HTTPS for camera and microphone access outside localhost. Configure a TURN relay for calls between participants whose networks block direct WebRTC connections.

| Environment variable | Purpose |
| --- | --- |
| `PORT` | HTTP listening port. Defaults to `3000`. |
| `TURN_URL`, `TURN_USERNAME`, `TURN_PASSWORD` | Connection details for your TURN relay. Set all three together. |
| `PROFILES_FILE` | Writable path for saved contact profiles. Defaults to `.profiles.json` in the project directory. Use persistent storage across deployments. |

The frontend uses browser JavaScript, WebRTC, and MediaRecorder. The Node.js server uses Express for the web and AI endpoints and Socket.IO for presence and call signaling. The profile store is designed for a single server process.

## Author and license

Aman Kumar Singh · ISC
