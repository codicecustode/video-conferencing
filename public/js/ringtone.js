export function createRingtone(onEnabled) {
  let context;
  let timer;
  let ringing = false;
  let enabled = false;
  const notes = new Set();

  function pulse() {
    if (context?.state !== "running") return;
    for (const [frequency, delay] of [
      [620, 0],
      [780, 0.25],
    ]) {
      const tone = context.createOscillator();
      const volume = context.createGain();
      const start = context.currentTime + delay;
      tone.frequency.value = frequency;
      tone.connect(volume).connect(context.destination);
      volume.gain.setValueAtTime(0, start);
      volume.gain.linearRampToValueAtTime(0.09, start + 0.035);
      volume.gain.exponentialRampToValueAtTime(0.001, start + 0.21);
      tone.start(start);
      tone.stop(start + 0.22);
      notes.add(tone);
      tone.onended = () => notes.delete(tone);
    }
  }

  return {
    async enable() {
      if (enabled) return;
      try {
        context ??= new AudioContext();
        await context.resume();
        enabled = context.state === "running";
        onEnabled(enabled);
        if (enabled && ringing) pulse();
      } catch {
        onEnabled(false);
      }
    },
    setRinging(next) {
      if (next === ringing) return;
      ringing = next;
      clearInterval(timer);
      if (ringing) {
        pulse();
        timer = setInterval(pulse, 2000);
      } else {
        for (const tone of notes) tone.stop();
      }
    },
  };
}
