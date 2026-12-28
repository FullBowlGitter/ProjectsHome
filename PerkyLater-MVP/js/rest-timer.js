const seconds = value => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : 0;
};

export const createRestTimer = ({
  onTick = () => {},
  onComplete = () => {},
  prepareCue = () => () => {},
  setIntervalFn = setInterval,
  clearIntervalFn = clearInterval,
}) => {
  let interval = null, left = 0, generation = 0, cue = null;
  const stop = (cancelCue = true) => {
    generation++;
    if (interval !== null) clearIntervalFn(interval);
    interval = null;
    if (cancelCue) { cue?.cancel?.(); cue = null; }
  };
  const start = value => {
    stop();
    cue = prepareCue();
    const play = cue;
    left = seconds(value);
    const ownGeneration = generation;
    const tick = () => {
      if (ownGeneration !== generation) return;
      onTick(left);
      if (left <= 0) {
        stop(false);
        try { onComplete(); play(); }
        finally { cue = null; }
        return;
      }
      left--;
    };
    tick();
    if (ownGeneration === generation) interval = setIntervalFn(tick, 1000);
  };
  const add = value => {
    const amount = seconds(value);
    if (interval === null) { start(amount); return; }
    left += amount;
    onTick(left);
  };
  return { start, stop, add, active: () => interval !== null };
};

export const prepareRestCue = (
  AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext,
  vibrate = globalThis.navigator?.vibrate?.bind(globalThis.navigator),
) => {
  let context = null;
  try {
    if (AudioContextClass) {
      context = new AudioContextClass();
      if (context.state === "suspended") {
        const resumed = context.resume();
        resumed?.catch?.(error => console.warn("Could not resume rest-timer audio.", error));
      }
    }
  } catch (error) {
    context = null;
    console.warn("Rest-timer audio is unavailable.", error);
  }
  const play = () => {
    try {
      if (context && context.state !== "closed") {
        const oscillator = context.createOscillator(), gain = context.createGain(), now = context.currentTime;
        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(660, now);
        gain.gain.setValueAtTime(.0001, now);
        gain.gain.exponentialRampToValueAtTime(.12, now + .02);
        gain.gain.exponentialRampToValueAtTime(.0001, now + .35);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.onended = () => {
          try {
            if (context && context.state !== "closed") {
              const closing = context.close();
              closing?.catch?.(error => console.warn("Could not close rest-timer audio.", error));
            }
          } catch (error) { console.warn("Could not close rest-timer audio.", error); }
        };
        oscillator.start(now);
        oscillator.stop(now + .35);
      }
    } catch (error) { console.warn("Could not play the rest-timer chime.", error); }
    try { vibrate?.([120, 80, 120]); }
    catch (error) { console.warn("Could not vibrate for the rest timer.", error); }
  };
  play.cancel = () => {
    if (context && context.state !== "closed") {
      try {
        const closing = context.close();
        closing?.catch?.(error => console.warn("Could not close rest-timer audio.", error));
      } catch (error) { console.warn("Could not close rest-timer audio.", error); }
    }
    context = null;
  };
  return play;
};
