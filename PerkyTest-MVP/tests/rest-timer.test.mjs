import { test } from "node:test";
import assert from "node:assert/strict";
import { createRestTimer, prepareRestCue } from "../js/rest-timer.js";

test("rest timer supports +30s, Stop, stale callbacks, and one completion cue (AUD-027)", () => {
  let nextId = 0, prepared = 0, played = 0, completions = 0, cancelled = 0;
  const callbacks = new Map(), cleared = [], ticks = [];
  const timer = createRestTimer({
    onTick: value => ticks.push(value),
    onComplete: () => { completions++; },
    prepareCue: () => {
      prepared++;
      const play = () => { played++; };
      play.cancel = () => { cancelled++; };
      return play;
    },
    setIntervalFn: callback => { callbacks.set(++nextId, callback); return nextId; },
    clearIntervalFn: id => { cleared.push(id); callbacks.delete(id); },
  });
  timer.start(2);
  assert.deepEqual(ticks, [2]);
  assert.equal(prepared, 1);
  assert.equal(timer.active(), true);
  timer.add(30);
  assert.equal(ticks.at(-1), 31);
  const [id, stale] = [...callbacks.entries()][0];
  timer.stop();
  assert.equal(timer.active(), false);
  assert.equal(cancelled, 1);
  assert.ok(cleared.includes(id));
  stale();
  assert.equal(ticks.length, 2);
  timer.start(1);
  assert.equal(prepared, 2);
  const remaining = [...callbacks.values()][0];
  remaining();
  assert.equal(ticks.at(-1), 0);
  assert.equal(completions, 1);
  assert.equal(played, 1);
  assert.equal(cancelled, 1);
  assert.equal(timer.active(), false);
  remaining();
  assert.equal(completions, 1);
  assert.equal(played, 1);
  timer.add(30);
  assert.equal(prepared, 3);
  assert.equal(ticks.at(-1), 30);
  assert.equal(timer.active(), true);
  timer.stop();
  assert.equal(cancelled, 2);
});

test("rest cue prepares Web Audio and vibrates on completion, with a silent fallback (AUD-027)", () => {
  const contexts = [], oscillators = [], vibrations = [];
  class FakeAudioContext {
    constructor() {
      this.state = "suspended";
      this.currentTime = 4;
      this.destination = {};
      contexts.push(this);
    }
    resume() { this.state = "running"; return Promise.resolve(); }
    createOscillator() {
      const oscillator = {
        frequency: { setValueAtTime: (...args) => { oscillator.frequencyArgs = args; } },
        connect() {},
        start: (...args) => { oscillator.startArgs = args; },
        stop: (...args) => { oscillator.stopArgs = args; },
      };
      oscillators.push(oscillator);
      return oscillator;
    }
    createGain() {
      return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} };
    }
    close() { this.state = "closed"; return Promise.resolve(); }
  }
  const play = prepareRestCue(FakeAudioContext, pattern => vibrations.push(pattern));
  assert.equal(contexts.length, 1);
  assert.equal(contexts[0].state, "running");
  play();
  assert.equal(oscillators.length, 1);
  assert.deepEqual(oscillators[0].frequencyArgs, [660, 4]);
  assert.deepEqual(oscillators[0].startArgs, [4]);
  assert.deepEqual(oscillators[0].stopArgs, [4.35]);
  assert.deepEqual(vibrations, [[120, 80, 120]]);
  oscillators[0].onended();
  assert.equal(contexts[0].state, "closed");
  const cancelled = prepareRestCue(FakeAudioContext, null);
  cancelled.cancel();
  assert.equal(contexts[1].state, "closed");
  const fallbackVibrations = [];
  const fallback = prepareRestCue(null, pattern => fallbackVibrations.push(pattern));
  fallback();
  assert.deepEqual(fallbackVibrations, [[120, 80, 120]]);
  assert.doesNotThrow(() => prepareRestCue(null, null)());
});
