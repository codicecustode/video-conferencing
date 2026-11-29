export const element = (id) => document.getElementById(id);

const labels = { online: "Online", offline: "Offline", busy: "In a call" };
const order = { online: 0, busy: 1, offline: 2 };

export function initials(name) {
  return name
    .split(" ")
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join("")
    .toLocaleUpperCase();
}

export function showContacts(contacts, disabled, onCall) {
  const search = element("search").value.trim().toLocaleLowerCase();
  const list = element("contacts-list");
  const focused = list.contains(document.activeElement)
    ? document.activeElement.dataset.contact
    : null;
  const online = contacts.filter(({ status }) => status !== "offline").length;
  element("online-count").textContent = online + " online";
  const filtered = contacts.filter(({ name }) => name.toLocaleLowerCase().includes(search));
  filtered.sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name));
  const rows = filtered.map((contact) => {
    const row = document.createElement("li");
    row.className = "contact";
    const avatar = document.createElement("span");
    avatar.className = "avatar";
    avatar.dataset.tone = contact.id.charCodeAt(0) % 3;
    avatar.textContent = initials(contact.name);
    avatar.setAttribute("aria-hidden", "true");
    const info = document.createElement("div");
    info.className = "contact-info";
    const name = document.createElement("strong");
    name.textContent = contact.name;
    name.title = contact.name;
    const presence = document.createElement("span");
    presence.className = "presence";
    presence.dataset.status = contact.status;
    const dot = document.createElement("span");
    dot.className = "dot";
    presence.append(dot, labels[contact.status]);
    info.append(name, presence);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button contact-call";
    button.dataset.contact = contact.id;
    button.textContent = "Call";
    button.setAttribute("aria-label", "Call " + contact.name);
    button.disabled = disabled || contact.status !== "online";
    button.onclick = () => onCall(contact);
    row.append(avatar, info, button);
    return row;
  });
  list.replaceChildren(...rows);
  if (focused) list.querySelector('[data-contact="' + CSS.escape(focused) + '"]')?.focus();
  const empty = element("empty-contacts");
  empty.hidden = rows.length > 0;
  empty.textContent = search
    ? "No contacts match your search."
    : "Contacts appear when people join Relay.";
}

const stages = {
  idle: ["Standby", "Ready to connect", "Your call will appear here."],
  outgoing: ["Ringing", "Calling", "Waiting for them to answerâ€¦"],
  incoming: ["Incoming call", "Incoming call", "Accept to turn on your camera and microphone."],
  connecting: ["Connecting", "Connecting", "Getting your camera and microphone readyâ€¦"],
  connected: ["In call", "Camera off", "Youâ€™re connected. Audio can continue."],
};

export function showCall(call, canRecord) {
  const phase = call?.phase || "idle";
  const [label, title, detail] = stages[phase];
  const callState = element("call-state");
  callState.dataset.phase = phase;
  element("stage").dataset.phase = phase;
  callState.textContent = label;
  element("room-title").textContent = call?.peer.name || "Call workspace";
  element("stage-title").textContent = phase === "incoming" ? call.peer.name : title;
  element("stage-detail").textContent = detail;
  const avatar = element("call-avatar");
  if (call) avatar.textContent = initials(call.peer.name);
  else avatar.innerHTML = '<i class="fa-solid fa-video" aria-hidden="true"></i>';
  element("stage-actions").hidden = phase !== "incoming";
  element("hangup").disabled = !call || phase === "incoming";
  element("hangup").querySelector("span").textContent =
    phase === "outgoing" ? "Cancel call" : "End call";
  element("record").disabled = !canRecord;
  const remoteVideo = element("remote-video");
  const remoteTrack = remoteVideo.srcObject?.getVideoTracks()[0];
  remoteVideo.hidden =
    phase !== "connected" || !remoteTrack || remoteTrack.muted || call.remoteCameraOff;
  const showSelf = phase === "connected" && Boolean(call.showSelf);
  const localVisible = Boolean(element("local-video").srcObject?.getVideoTracks()[0]?.enabled);
  const stage = element("stage");
  stage.classList.toggle("self-on-stage", showSelf);
  element("stage-content").hidden = showSelf ? localVisible : !remoteVideo.hidden;
  if (showSelf && !localVisible) {
    avatar.textContent = "You";
    element("stage-title").textContent = "Your camera is off";
  }
  const swap = element("switch-view");
  swap.hidden = phase !== "connected";
  if (!swap.hidden) {
    const next = showSelf ? call.peer.name : "You";
    swap.querySelector("span").textContent = next;
    swap.title = showSelf
      ? "Show " + next + " on the main stage"
      : "Show yourself on the main stage";
    swap.setAttribute("aria-label", swap.title);
    swap.classList.toggle("camera-off", showSelf ? remoteVideo.hidden : !localVisible);
  }
  for (const [id, kind, icon, text] of [
    ["mic", "audio", "microphone", "Mic"],
    ["camera", "video", "video", "Camera"],
  ]) {
    const track = element("local-video")
      .srcObject?.getTracks()
      .find((item) => item.kind === kind);
    const button = element(id);
    button.disabled = !track;
    button.setAttribute("aria-pressed", String(Boolean(track && !track.enabled)));
    button.setAttribute("aria-label", text + (track ? (track.enabled ? " on" : " off") : ""));
    button.firstElementChild.className =
      "fa-solid fa-" + icon + (track && !track.enabled ? "-slash" : "");
  }
  element("self-preview").hidden = !localVisible;
}
