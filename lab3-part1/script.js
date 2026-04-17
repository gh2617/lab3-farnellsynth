
let audioCtx = null;
let activeNodes = [];
 
function makeBrownNoise(ctx, amplitude = 3.5) {
  const bufferSize = 10 * ctx.sampleRate;
  const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const output = noiseBuffer.getChannelData(0);
 
  let lastOut = 0;
  for (let i = 0; i < bufferSize; i++) {
    const brown = Math.random() * 2 - 1;
    output[i] = (lastOut + 0.02 * brown) / 1.02;
    lastOut = output[i];
    output[i] *= amplitude;
  }
 
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer;
  source.loop = true;
  return source;
}
 
function startBrook() {
  if (audioCtx) return;
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
 

  const audioNoise = makeBrownNoise(audioCtx, 3.5);
 
  const audioLPF = audioCtx.createBiquadFilter();
  audioLPF.type = "lowpass";
  audioLPF.frequency.value = 400;
  audioLPF.Q.value = 0.707; // Butterworth — no resonance on the source
 

  const controlNoise = makeBrownNoise(audioCtx, 3.5);
 
  const controlLPF = audioCtx.createBiquadFilter();
  controlLPF.type = "lowpass";
  controlLPF.frequency.value = 14;
  controlLPF.Q.value = 0.707;
 
  const controlScale = audioCtx.createGain();
  controlScale.gain.value = 400; // the "* 400"
 

  const rhpf = audioCtx.createBiquadFilter();
  rhpf.type = "highpass";
  rhpf.frequency.value = 500; // the "+ 500" offset
  rhpf.Q.value = 25;
 

  const outGain = audioCtx.createGain();
  outGain.gain.value = 0.55;
 
  
  controlNoise.connect(controlLPF);
  controlLPF.connect(controlScale);
  controlScale.connect(rhpf.frequency);
 
  audioNoise.connect(audioLPF);
  audioLPF.connect(rhpf);
  rhpf.connect(outGain);
  outGain.connect(audioCtx.destination);
 
  audioNoise.start();
  controlNoise.start();
 
  activeNodes = [audioNoise, controlNoise];
}
 
function stopBrook() {
  if (!audioCtx) return;
 
  activeNodes.forEach((node) => {
    try { node.stop(); } catch (e) {}
  });
  activeNodes = [];
 
  audioCtx.close();
  audioCtx = null;
}
 
document.getElementById("startBtn").addEventListener("click", startBrook);
document.getElementById("stopBtn").addEventListener("click", stopBrook);
 
