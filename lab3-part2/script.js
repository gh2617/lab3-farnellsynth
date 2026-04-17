// =====================================================================
// Lab 3 Part 2 — Thunder
// =====================================================================
//
// Procedural thunder in the style of Andy Farnell's "Designing Sound"
// (chapter 53). Thunder is built from three overlapping ideas:
//
//   1. An initial high-frequency CRACK (only for "close" strikes).
//      This is a short bandpass-filtered noise burst with a very fast
//      attack and a short exponential decay. Perceptually it is the
//      "immediate" part of the lightning discharge.
//
//   2. A long, low-frequency RUMBLE with a multi-peak rolling envelope.
//      Brown noise → a slowly-closing lowpass filter → a gain node
//      whose envelope dips and peaks several times over 5–14 seconds.
//      Atmospheric absorption attenuates high frequencies first, so the
//      filter's cutoff drops over the event's lifetime. The multi-peak
//      envelope simulates the way thunder "rolls" as sound arrives from
//      different points along the lightning channel and after bouncing
//      off clouds and ground.
//
//   3. An ATMOSPHERIC DELAY (feedback delay network with a lowpass in
//      the loop) that approximates reverberation and dispersion. Each
//      echo is both quieter and duller than the last, just as it would
//      be in the real atmosphere.
//
// A secondary slow brown-noise source modulates the main lowpass cutoff
// so the rumble doesn't sound like static-filtered noise but instead
// breathes and wanders. A separate "rain" toggle layers in a quiet,
// high-passed white noise to sell the storm as a scene.
// =====================================================================
 
let thunderCtx = null;
let thunderSources = [];
let rainNodes = [];
 
function ensureCtx() {
  if (!thunderCtx) {
    thunderCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  return thunderCtx;
}
 
// ---- noise buffer helpers --------------------------------------------
function makeWhiteNoiseBuffer(ctx, durationSec) {
  const size = Math.max(1, Math.floor(durationSec * ctx.sampleRate));
  const buf = ctx.createBuffer(1, size, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < size; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}
 
function makeBrownNoiseBuffer(ctx, durationSec, amplitude = 3.5) {
  const size = Math.max(1, Math.floor(durationSec * ctx.sampleRate));
  const buf = ctx.createBuffer(1, size, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < size; i++) {
    const w = Math.random() * 2 - 1;
    data[i] = (last + 0.02 * w) / 1.02;
    last = data[i];
    data[i] *= amplitude;
  }
  return buf;
}
 
// ---- the main thunder voice ------------------------------------------
function playThunder({ distance = "far" } = {}) {
  const ctx = ensureCtx();
  const now = ctx.currentTime;
  const isClose = distance === "close";
  const duration = isClose ? 5 + Math.random() * 3 : 8 + Math.random() * 6;
 
  // ================================================================
  // 1. INITIAL CRACK (close thunder only)
  // ================================================================
  if (isClose) {
    const crackSrc = ctx.createBufferSource();
    crackSrc.buffer = makeWhiteNoiseBuffer(ctx, 0.5);
 
    const crackHP = ctx.createBiquadFilter();
    crackHP.type = "highpass";
    crackHP.frequency.value = 400;
 
    const crackBP = ctx.createBiquadFilter();
    crackBP.type = "bandpass";
    crackBP.frequency.value = 1200;
    crackBP.Q.value = 1.2;
 
    const crackEnv = ctx.createGain();
    crackEnv.gain.setValueAtTime(0, now);
    crackEnv.gain.linearRampToValueAtTime(0.7, now + 0.003);
    crackEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
 
    crackSrc.connect(crackHP);
    crackHP.connect(crackBP);
    crackBP.connect(crackEnv);
    crackEnv.connect(ctx.destination);
 
    crackSrc.start(now);
    crackSrc.stop(now + 0.5);
    thunderSources.push(crackSrc);
  }
 
  // ================================================================
  // 2. RUMBLE BODY
  // ================================================================
  const rumbleSrc = ctx.createBufferSource();
  rumbleSrc.buffer = makeBrownNoiseBuffer(ctx, duration + 1);
 
  // Main atmospheric lowpass — sweeps DOWN over time
  const rumbleLPF = ctx.createBiquadFilter();
  rumbleLPF.type = "lowpass";
  const startCut = isClose ? 500 : 220;
  const endCut   = isClose ? 80  : 50;
  rumbleLPF.frequency.setValueAtTime(startCut, now);
  rumbleLPF.frequency.exponentialRampToValueAtTime(endCut, now + duration);
  rumbleLPF.Q.value = 0.9;
 
  // Low-shelf to add body/weight in the 120 Hz region
  const body = ctx.createBiquadFilter();
  body.type = "lowshelf";
  body.frequency.value = 120;
  body.gain.value = 6;
 
  // Slow "wobble" — modulate the cutoff with another brown-noise LFO so
  // the rumble breathes instead of sounding like static filtered noise.
  const modSrc = ctx.createBufferSource();
  modSrc.buffer = makeBrownNoiseBuffer(ctx, duration + 1, 3.5);
  const modLPF = ctx.createBiquadFilter();
  modLPF.type = "lowpass";
  modLPF.frequency.value = 5;
  const modScale = ctx.createGain();
  modScale.gain.value = 60;
  modSrc.connect(modLPF);
  modLPF.connect(modScale);
  modScale.connect(rumbleLPF.frequency);
 
  // ---- Multi-peak rolling envelope --------------------------------
  // Thunder has no single shape. It rises, dips, peaks again, dips,
  // fades. We generate 3–5 random peaks with exponential ramps, which
  // gives every strike a slightly different character.
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, now);
 
  const attack  = isClose ? 0.08 : 0.6;
  const peakAmp = isClose ? 1.0  : 0.7;
  env.gain.exponentialRampToValueAtTime(peakAmp, now + attack);
 
  const numRolls = 3 + Math.floor(Math.random() * 3);
  let t = attack;
  for (let i = 0; i < numRolls; i++) {
    const dipTime = t + 0.3 + Math.random() * 0.6;
    const dipVal  = peakAmp * (0.25 + Math.random() * 0.3) *
                    (1 - i / (numRolls * 1.5));
    env.gain.exponentialRampToValueAtTime(
      Math.max(0.001, dipVal), now + dipTime);
 
    const peakTime = dipTime + 0.4 + Math.random() * 0.8;
    const peakVal  = peakAmp * (0.5 + Math.random() * 0.5) *
                     (1 - i / (numRolls + 2));
    env.gain.exponentialRampToValueAtTime(
      Math.max(0.001, peakVal), now + peakTime);
    t = peakTime;
  }
  env.gain.exponentialRampToValueAtTime(0.0001, now + duration);
 
  // ================================================================
  // 3. ATMOSPHERIC FEEDBACK DELAY (dispersion / reverberation)
  // ================================================================
  const delay = ctx.createDelay(2.0);
  delay.delayTime.value = isClose ? 0.22 : 0.6;
 
  const delayFilt = ctx.createBiquadFilter();
  delayFilt.type = "lowpass";
  delayFilt.frequency.value = 150;
 
  const delayFB = ctx.createGain();
  delayFB.gain.value = 0.35;
 
  delay.connect(delayFilt);
  delayFilt.connect(delayFB);
  delayFB.connect(delay);
 
  const wet = ctx.createGain();
  wet.gain.value = 0.6;
 
  // ================================================================
  // 4. MASTER OUTPUT
  // ================================================================
  const master = ctx.createGain();
  master.gain.value = 1.2;
 
  // Wire the dry path
  rumbleSrc.connect(rumbleLPF);
  rumbleLPF.connect(body);
  body.connect(env);
  env.connect(master);
 
  // Wet (delay) send
  env.connect(delay);
  delay.connect(wet);
  wet.connect(master);
 
  master.connect(ctx.destination);
 
  rumbleSrc.start(now);
  rumbleSrc.stop(now + duration + 1);
  modSrc.start(now);
  modSrc.stop(now + duration + 1);
 
  thunderSources.push(rumbleSrc, modSrc);
}
 
// ---- Rain layer (atmosphere only) ------------------------------------
function toggleRain() {
  const btn = document.getElementById("rainBtn");
  if (rainNodes.length > 0) {
    rainNodes.forEach((n) => { try { n.stop(); } catch (e) {} });
    rainNodes = [];
    btn.textContent = "Rain On";
    return;
  }
  const ctx = ensureCtx();
  const src = ctx.createBufferSource();
  src.buffer = makeWhiteNoiseBuffer(ctx, 4);
  src.loop = true;
 
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 1800;
 
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 8000;
 
  const g = ctx.createGain();
  g.gain.value = 0.04;
 
  src.connect(hp);
  hp.connect(lp);
  lp.connect(g);
  g.connect(ctx.destination);
 
  src.start();
  rainNodes.push(src);
  btn.textContent = "Rain Off";
}
 
function stopAll() {
  if (!thunderCtx) return;
  thunderSources.forEach((n) => { try { n.stop(); } catch (e) {} });
  rainNodes.forEach((n) => { try { n.stop(); } catch (e) {} });
  thunderSources = [];
  rainNodes = [];
  thunderCtx.close();
  thunderCtx = null;
  const btn = document.getElementById("rainBtn");
  if (btn) btn.textContent = "Rain On";
}
 
document.getElementById("distantBtn").addEventListener("click",
  () => playThunder({ distance: "far" }));
document.getElementById("closeBtn").addEventListener("click",
  () => playThunder({ distance: "close" }));
document.getElementById("rainBtn").addEventListener("click", toggleRain);
document.getElementById("stopBtn").addEventListener("click", stopAll);
 
