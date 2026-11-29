import { setMeetingTranscript } from "./meetingAssistant.js";
import { createRecording } from "./audioRecorder.js";
import { createPeer, openMedia } from "./peerCall.js";
import { createRingtone } from "./ringtone.js";
import { element, initials, showCall, showContacts } from "./view.js";

const socket = io();
const profileDialog = element("profile-dialog");
const profileForm = element("profile-form");
const localVideo = element("local-video");
const remoteVideo = element("remote-video");
const profileKey = "relay-profile";
const ringtone = createRingtone((enabled) => {
  const button = element("sound");
  button.querySelector("span").textContent = enabled ? "Ringtone enabled" : "Enable ringtone";
  button.setAttribute("aria-pressed", String(enabled));
});

let profile;
let contacts = [];
let iceServers = [];
let call;
let starting = false;
let signedIn = false;
let recording;
let recordingBlob;
let downloadUrl;

function notice(text) {
  element("notice").textContent = text;
}

function render() {
  element("connection").dataset.online = signedIn;
  element("connection-text").textContent = signedIn
    ? "Connected"
    : socket.connected
      ? "Join workspace"
      : "Disconnected";
  showContacts(
    contacts.filter(({ id }) => id !== profile?.id),
    !signedIn || Boolean(call) || starting,
    dial,
  );
  showCall(call);
  ringtone.setRinging(call?.phase === "incoming");
}

async function join(data) {
  const submit = profileForm.querySelector("button");
  submit.disabled = true;
  try {
    const response = await socket.timeout(8000).emitWithAck("profile:join", data);
    if (response.error) {
      if (!profileDialog.open) profileDialog.showModal();
      element("profile-error").textContent = data.name ? response.error : "";
      return;
    }
    ({ profile, iceServers, contacts } = response);
    if (response.token) localStorage.setItem(profileKey, response.token);
    signedIn = true;
    const avatar = element("self");
    avatar.textContent = initials(profile.name);
    avatar.title = profile.name;
    avatar.setAttribute("aria-label", profile.name);
    avatar.hidden = false;
    profileDialog.close();
    notice("");
  } catch {
    if (!profileDialog.open) profileDialog.showModal();
    element("profile-error").textContent = "Could not reach the workspace. Try again.";
  } finally {
    submit.disabled = false;
    render();
  }
}

socket.on("connect", () => {
  const token = localStorage.getItem(profileKey);
  if (token) join({ token });
  else {
    if (!profileDialog.open) profileDialog.showModal();
    render();
  }
});

profileForm.onsubmit = (event) => {
  event.preventDefault();
  ringtone.enable();
  join({ name: element("name").value });
};
profileDialog.addEventListener("cancel", (event) => event.preventDefault());
element("sound").onclick = () => ringtone.enable();
element("search").oninput = render;

socket.on("contacts", (list) => {
  contacts = list;
  render();
});

async function dial(peer) {
  if (call || starting) return;
  ringtone.enable();
  starting = true;
  notice("");
  render();
  try {
    const response = await socket.timeout(5000).emitWithAck("call:start", peer.id);
    if (response.error) notice(response.error);
    else if (signedIn) call = { id: response.id, peer, caller: true, phase: "outgoing" };
  } catch {
    notice("Could not reach the contact. Try again.");
  } finally {
    starting = false;
    render();
  }
}

socket.on("call:incoming", (incoming) => {
  call = { ...incoming, phase: "incoming" };
  notice(incoming.peer.name + " is calling.");
  render();
  element("accept").focus();
});

function endLocally(message) {
  const previous = call;
  call = null;
  element("peer-recording").textContent = "";
  previous?.rtc?.close();
  if (recording?.recorder.state !== "inactive") recording?.recorder.stop();
  localVideo.srcObject?.getTracks().forEach((track) => track.stop());
  localVideo.srcObject = remoteVideo.srcObject = null;
  notice(message);
  render();
}

socket.on("disconnect", (reason) => {
  signedIn = false;
  const message =
    reason === "io server disconnect"
      ? "This profile was opened in another tab. Reload to use it here."
      : "Disconnected. Reconnecting…";
  contacts = contacts.map((contact) => ({ ...contact, status: "offline" }));
  endLocally(message);
});

socket.on("call:ended", ({ id, reason, by }) => {
  if (call?.id !== id) return;
  const messages = {
    declined: by === profile.id ? "You declined the call." : "Call declined.",
    ended: by === profile.id ? "You ended the call." : call.peer.name + " ended the call.",
    failed: "Connection failed. Try calling again.",
    offline: call.peer.name + " went offline.",
    missed: "No answer from " + (call.caller ? call.peer.name : "you") + ".",
  };
  endLocally(call.failure || messages[reason]);
});

function fail(session, message) {
  if (call !== session) return;
  session.failure = message;
  socket.emit("call:end", session.id, "failed");
  endLocally(message);
}

async function connect(session) {
  const stream = await openMedia();
  if (call !== session) {
    stream.getTracks().forEach((track) => track.stop());
    return null;
  }
  localVideo.srcObject = stream;
  session.rtc = createPeer({
    stream,
    iceServers,
    send: (signal) => {
      if (call === session) socket.emit("call:signal", { id: session.id, ...signal });
    },
    onRemoteStream(remote) {
      if (call !== session || !remote) return;
      remoteVideo.srcObject = remote;
      const track = remote.getVideoTracks()[0];
      track?.addEventListener("mute", render);
      track?.addEventListener("unmute", render);
      render();
    },
    onState(state) {
      if (call !== session) return;
      if (state === "disconnected")
        notice("Connection interrupted. Reconnecting to " + session.peer.name + "…");
      if (state === "failed") fail(session, "Connection lost. Try calling again.");
      if (state === "connected") {
        session.phase = "connected";
        socket.emit("call:connected", session.id);
        notice("");
        render();
      }
    },
  });
  render();
  if (session.caller) await session.rtc.offer();
  return session.rtc;
}

socket.on("call:accepted", ({ id }) => {
  if (call?.id !== id) return;
  const session = call;
  session.phase = "connecting";
  notice("");
  render();
  session.signaling = connect(session).catch(() => {
    fail(session, "Could not start the call. Check camera and microphone access and try again.");
    return null;
  });
});

socket.on("call:signal", (signal) => {
  const session = call;
  if (session?.id !== signal.id || !session.signaling) return;
  if (signal.recordingState) {
    const messages = {
      recording: " is recording this call’s audio.",
      paused: " paused audio recording.",
      stopped: " stopped audio recording.",
    };
    const message = messages[signal.recordingState];
    if (message) element("peer-recording").textContent = session.peer.name + message;
    return;
  }
  if (typeof signal.cameraOff === "boolean") {
    session.remoteCameraOff = signal.cameraOff;
    render();
    return;
  }
  session.signaling = session.signaling
    .then(async (rtc) => {
      if (rtc && call === session) await rtc.receive(signal);
      return rtc;
    })
    .catch(() => {
      fail(session, "Could not connect. Try calling again.");
      return null;
    });
});

element("accept").onclick = () => {
  ringtone.enable();
  if (call?.phase === "incoming") socket.emit("call:accept", call.id);
};

element("switch-view").onclick = () => {
  if (call?.phase !== "connected") return;
  call.showSelf = !call.showSelf;
  render();
};

function hangUp() {
  if (call) socket.emit("call:end", call.id);
}
element("decline").onclick = hangUp;
element("hangup").onclick = hangUp;

for (const [id, kind] of [
  ["mic", "audio"],
  ["camera", "video"],
]) {
  element(id).onclick = () => {
    const track = localVideo.srcObject?.getTracks().find((item) => item.kind === kind);
    if (!track) return;
    track.enabled = !track.enabled;
    if (kind === "video") socket.emit("call:signal", { id: call.id, cameraOff: !track.enabled });
    render();
  };
}

function featureNotice(title, message) {
  element("feature-title").textContent = title;
  element("feature-message").textContent = message;
  const dialog = element("feature-dialog");
  if (!dialog.open) dialog.showModal();
}

let checkingRecording = false;
element("record").onclick = async () => {
  if (recording) {
    if (recording.recorder.state !== "inactive") recording.recorder.stop();
    return;
  }
  if (checkingRecording) return;
  if (call?.phase !== "connected") {
    featureNotice("Recording unavailable", "Connect to a call before starting a recording.");
    return;
  }
  if (!window.MediaRecorder || !window.AudioContext) {
    featureNotice("Recording unavailable", "This browser does not support audio recording.");
    return;
  }
  const session = call;
  checkingRecording = true;
  try {
    let enabled;
    try {
      const response = await fetch("/features/recording", { signal: AbortSignal.timeout(6000) });
      if (!response.ok) throw new Error();
      enabled = (await response.json()).enabled === true;
    } catch {
      if (call === session)
        featureNotice("Recording unavailable", "Could not reach the recording service. Try again.");
      return;
    }
    if (call !== session || session.phase !== "connected") return;
    if (!enabled) {
      featureNotice(
        "Recording is not enabled",
        "Ask the host to configure the Groq API key and restart Relay.",
      );
      return;
    }
    if (
      ![localVideo.srcObject, remoteVideo.srcObject].every((stream) =>
        stream?.getAudioTracks().some((track) => track.readyState === "live"),
      )
    ) {
      featureNotice(
        "Recording unavailable",
        "Call audio is not ready yet. Try again once both participants are connected.",
      );
      return;
    }
    recording = createRecording([localVideo.srcObject, remoteVideo.srcObject]);
    const announce = (recordingState) => {
      if (call === session) socket.emit("call:signal", { id: session.id, recordingState });
    };
    announce("recording");
    recording.recorder.onpause = () => announce("paused");
    recording.recorder.onresume = () => announce("recording");
    element("record").querySelector("span").textContent = "Stop recording";
    element("pause").hidden = false;
    element("pause").querySelector("span").textContent = "Pause";
    recording.result
      .then((blob) => {
        recordingBlob = blob;
        setMeetingTranscript("");
        element("transcribe").disabled = false;
        if (downloadUrl) URL.revokeObjectURL(downloadUrl);
        downloadUrl = URL.createObjectURL(blob);
        element("download").href = downloadUrl;
        const ext = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm";
        element("download").download = "relay-recording." + ext;
        element("transcript").textContent = "";
        element("recording-result").hidden = false;
      })
      .catch(() =>
        featureNotice("Recording failed", "The recording could not be saved. Please try again."),
      )
      .finally(() => {
        announce("stopped");
        recording = null;
        element("record").querySelector("span").textContent = "Record";
        element("pause").hidden = true;
        render();
      });
  } catch {
    featureNotice("Recording unavailable", "Your browser could not start the audio recorder.");
  } finally {
    checkingRecording = false;
  }
};

element("pause").onclick = () => {
  if (!recording) return;
  const { recorder } = recording;
  if (recorder.state === "paused") {
    recorder.resume();
    element("pause").querySelector("span").textContent = "Pause";
  } else if (recorder.state === "recording") {
    recorder.pause();
    element("pause").querySelector("span").textContent = "Resume";
  }
};

element("transcribe").onclick = async () => {
  const button = element("transcribe");
  const output = element("transcript");
  const source = recordingBlob;
  if (!source) return;
  button.disabled = true;
  output.textContent = "Transcribing…";
  try {
    const form = new FormData();
    form.append("audioFile", recordingBlob, element("download").download);
    const response = await fetch("/transcript", { method: "POST", body: form });
    const result = await response.json();
    if (source !== recordingBlob) return;
    if (response.ok && result.text?.trim()) setMeetingTranscript(result.text);
    output.textContent = result.text || result.error || "No speech was detected.";
    if (!response.ok) featureNotice("Transcription unavailable", output.textContent);
  } catch {
    if (source === recordingBlob)
      output.textContent = "Transcription is unavailable. You can still download your recording.";
  } finally {
    if (source === recordingBlob) button.disabled = false;
  }
};
