import { randomUUID } from "node:crypto";

const ringDuration = 30_000;
const setupDuration = 45_000;

export function attachLobby(io, profiles, iceServers) {
  const sockets = new Map();
  const calls = new Map();

  function directory() {
    return profiles.list().map((profile) => ({
      ...profile,
      status: calls.has(profile.id) ? "busy" : sockets.has(profile.id) ? "online" : "offline",
    }));
  }

  function broadcast() {
    const contacts = directory();
    for (const socket of sockets.values()) socket.emit("contacts", contacts);
  }

  function send(call, event, payload) {
    for (const id of [call.caller, call.callee])
      sockets.get(id)?.emit(event, { id: call.id, ...payload });
  }

  function end(call, reason, by) {
    clearTimeout(call.timer);
    calls.delete(call.caller);
    calls.delete(call.callee);
    send(call, "call:ended", { reason, by });
    broadcast();
  }

  io.on("connection", (socket) => {
    let joining = false;
    socket.on("profile:join", async (data, respond) => {
      if (typeof respond !== "function" || joining || socket.data.profile) return;
      joining = true;
      try {
        let profile = profiles.authenticate(data?.token);
        let token;
        if (!profile) {
          const name = typeof data?.name === "string" ? data.name.trim().replace(/\s+/gu, " ") : "";
          if (!name || name.length > 40)
            return respond({ error: "Enter a name between 1 and 40 characters." });
          ({ profile, token } = await profiles.create(name));
        }
        if (!socket.connected) return;
        sockets.get(profile.id)?.disconnect();
        socket.data.profile = profile;
        sockets.set(profile.id, socket);
        respond({ profile, token, iceServers, contacts: directory() });
        broadcast();
      } catch (error) {
        console.error("Could not save a profile", error.code || error.name);
        respond({ error: "Your profile could not be saved. Try again." });
      } finally {
        joining = false;
      }
    });

    function current(id) {
      const profile = socket.data.profile;
      const call = calls.get(profile?.id);
      return call?.id === id ? call : null;
    }

    socket.on("call:start", (target, respond) => {
      if (typeof respond !== "function") return;
      const caller = socket.data.profile?.id;
      if (!caller || caller === target)
        return respond({ error: "Choose another contact to call." });
      if (!sockets.has(target)) return respond({ error: "This contact is offline." });
      if (calls.has(target) || calls.has(caller))
        return respond({ error: "One of you is already in a call." });

      const call = { id: randomUUID(), caller, callee: target, phase: "ringing" };
      call.timer = setTimeout(() => end(call, "missed"), ringDuration);
      calls.set(caller, call);
      calls.set(target, call);
      respond({ id: call.id });
      sockets.get(target).emit("call:incoming", { id: call.id, peer: socket.data.profile });
      broadcast();
    });

    socket.on("call:accept", (id) => {
      const call = current(id);
      if (call?.callee !== socket.data.profile?.id || call?.phase !== "ringing") return;
      clearTimeout(call.timer);
      call.phase = "connecting";
      call.timer = setTimeout(() => end(call, "failed"), setupDuration);
      send(call, "call:accepted");
    });

    socket.on("call:signal", (data) => {
      const call = current(data?.id);
      if (!call || call.phase === "ringing") return;
      const sender = socket.data.profile.id;
      const peer = call.caller === sender ? call.callee : call.caller;
      if (data.description?.type === (sender === call.caller ? "offer" : "answer")) {
        sockets.get(peer)?.emit("call:signal", { id: call.id, description: data.description });
      } else if (["recording", "paused", "stopped"].includes(data.recordingState)) {
        sockets
          .get(peer)
          ?.emit("call:signal", { id: call.id, recordingState: data.recordingState });
      } else if (typeof data.cameraOff === "boolean") {
        sockets.get(peer)?.emit("call:signal", { id: call.id, cameraOff: data.cameraOff });
      } else if (data.candidate && typeof data.candidate.candidate === "string") {
        sockets.get(peer)?.emit("call:signal", { id: call.id, candidate: data.candidate });
      }
    });

    socket.on("call:connected", (id) => {
      const call = current(id);
      if (call?.phase !== "connecting") return;
      call.ready ??= new Set();
      call.ready.add(socket.data.profile.id);
      if (call.ready.size === 2) {
        clearTimeout(call.timer);
        call.phase = "connected";
      }
    });

    socket.on("call:end", (id, reason) => {
      const call = current(id);
      if (!call) return;
      const by = socket.data.profile.id;
      const declined = call.phase === "ringing" && by === call.callee;
      end(call, declined ? "declined" : reason === "failed" ? "failed" : "ended", by);
    });

    socket.on("disconnect", () => {
      const id = socket.data.profile?.id;
      if (!id || sockets.get(id) !== socket) return;
      sockets.delete(id);
      const call = calls.get(id);
      if (call) end(call, "offline", id);
      else broadcast();
    });
  });
}
