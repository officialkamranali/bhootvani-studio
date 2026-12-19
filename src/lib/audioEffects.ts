import type { AudioEffectId } from "../shared/studioData";

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function base64ToBlob(base64: string, mimeType = "audio/wav"): Blob {
  const bytes = base64ToBytes(base64);
  return new Blob([bytes.buffer as ArrayBuffer], { type: mimeType });
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function triggerAudioDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: "audio/wav" });
}

function createImpulseResponse(
  ctx: BaseAudioContext,
  durationSeconds: number,
  decay: number,
  intensity: number,
): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * durationSeconds);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);

  for (let c = 0; c < 2; c++) {
    const channelData = impulse.getChannelData(c);
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const envelope = Math.pow(1 - t, decay);
      channelData[i] = (Math.random() * 2 - 1) * envelope * intensity;
    }
  }

  return impulse;
}

function createSaturationCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 2048;
  const buffer = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buffer);
  const k = Math.max(1, amount);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

function createStaticNoiseBuffer(
  ctx: BaseAudioContext,
  durationSeconds: number,
  gainAmount: number,
): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * durationSeconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = (Math.random() * 2 - 1) * gainAmount;
  }
  return buffer;
}

/**
 * Applies studio Web Audio API post-processing effects and returns a real
 * downloadable 16-bit PCM WAV Blob matching the selected preview effect.
 */
export async function applyStudioEffectToWav(
  base64Wav: string,
  effectId: AudioEffectId,
): Promise<Blob> {
  if (effectId === "none") {
    return base64ToBlob(base64Wav, "audio/wav");
  }

  const bytes = base64ToBytes(base64Wav);
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;

  const decodeCtx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    decoded = await decodeCtx.decodeAudioData(
      bytes.buffer.slice(0) as ArrayBuffer,
    );
  } finally {
    await decodeCtx.close().catch(() => undefined);
  }

  const isDeepDemon = effectId === "deep_demon";
  const isHauntedEcho = effectId === "haunted_echo";
  const isRoomReverb = effectId === "room_reverb";
  const isRadioPhone = effectId === "radio_phone";

  const playbackRate = isDeepDemon ? 0.84 : 1.0;
  const tailSeconds = isDeepDemon
    ? 2.6
    : isHauntedEcho
      ? 2.0
      : isRoomReverb
        ? 0.9
        : 0.25;

  const stretchedDuration = decoded.duration / playbackRate;
  const totalFrames = Math.ceil(
    (stretchedDuration + tailSeconds) * decoded.sampleRate,
  );
  const offlineCtx = new OfflineAudioContext(2, totalFrames, decoded.sampleRate);

  const source = offlineCtx.createBufferSource();
  source.buffer = decoded;
  source.playbackRate.value = playbackRate;

  const compressor = offlineCtx.createDynamicsCompressor();
  compressor.threshold.value = isRadioPhone ? -14 : -9;
  compressor.knee.value = 10;
  compressor.ratio.value = isRadioPhone ? 6 : 3.5;
  compressor.connect(offlineCtx.destination);

  if (isRoomReverb) {
    // Subtle closed-room reflections ("Band kamra")
    const dryGain = offlineCtx.createGain();
    dryGain.gain.value = 0.92;

    const convolver = offlineCtx.createConvolver();
    convolver.buffer = createImpulseResponse(offlineCtx, 0.72, 3.8, 0.48);

    const lowpass = offlineCtx.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.value = 2600;

    const wetGain = offlineCtx.createGain();
    wetGain.gain.value = 0.24;

    source.connect(dryGain);
    dryGain.connect(compressor);

    source.connect(convolver);
    convolver.connect(lowpass);
    lowpass.connect(wetGain);
    wetGain.connect(compressor);
  } else if (isHauntedEcho || isDeepDemon) {
    // Low-shelf resonance + cavernous haveli/gufa reverb + eerie slapback delay
    const lowShelf = offlineCtx.createBiquadFilter();
    lowShelf.type = "lowshelf";
    lowShelf.frequency.value = isDeepDemon ? 165 : 190;
    lowShelf.gain.value = isDeepDemon ? 6.5 : 2.0;

    const dryGain = offlineCtx.createGain();
    dryGain.gain.value = isDeepDemon ? 0.88 : 0.84;

    const convolver = offlineCtx.createConvolver();
    convolver.buffer = createImpulseResponse(
      offlineCtx,
      isDeepDemon ? 2.4 : 1.7,
      isDeepDemon ? 2.2 : 2.8,
      0.65,
    );

    const wetFilter = offlineCtx.createBiquadFilter();
    wetFilter.type = "lowpass";
    wetFilter.frequency.value = isDeepDemon ? 1750 : 2500;

    const wetGain = offlineCtx.createGain();
    wetGain.gain.value = isDeepDemon ? 0.46 : 0.36;

    const delay = offlineCtx.createDelay(1.0);
    delay.delayTime.value = isDeepDemon ? 0.3 : 0.22;
    const feedback = offlineCtx.createGain();
    feedback.gain.value = isDeepDemon ? 0.28 : 0.18;
    const delayGain = offlineCtx.createGain();
    delayGain.gain.value = isDeepDemon ? 0.26 : 0.16;

    source.connect(lowShelf);
    lowShelf.connect(dryGain);
    dryGain.connect(compressor);

    lowShelf.connect(convolver);
    convolver.connect(wetFilter);
    wetFilter.connect(wetGain);
    wetGain.connect(compressor);

    lowShelf.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(delayGain);
    delayGain.connect(compressor);
  } else if (isRadioPhone) {
    // Vintage telephone / walkie-talkie band-limited filter + subtle warm grit
    const highpass = offlineCtx.createBiquadFilter();
    highpass.type = "highpass";
    highpass.frequency.value = 390;
    highpass.Q.value = 0.85;

    const midBoost = offlineCtx.createBiquadFilter();
    midBoost.type = "peaking";
    midBoost.frequency.value = 1450;
    midBoost.Q.value = 1.4;
    midBoost.gain.value = 5.5;

    const lowpass = offlineCtx.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.value = 2850;
    lowpass.Q.value = 1.0;

    const shaper = offlineCtx.createWaveShaper();
    shaper.curve = createSaturationCurve(14);
    shaper.oversample = "2x";

    const outputTrim = offlineCtx.createGain();
    outputTrim.gain.value = 0.92;

    source.connect(highpass);
    highpass.connect(midBoost);
    midBoost.connect(lowpass);
    lowpass.connect(shaper);
    shaper.connect(outputTrim);
    outputTrim.connect(compressor);

    // Very subtle lo-fi line hiss underneath the voice
    const noiseSource = offlineCtx.createBufferSource();
    noiseSource.buffer = createStaticNoiseBuffer(
      offlineCtx,
      stretchedDuration + tailSeconds,
      0.0085,
    );
    const noiseFilter = offlineCtx.createBiquadFilter();
    noiseFilter.type = "bandpass";
    noiseFilter.frequency.value = 1500;
    noiseFilter.Q.value = 0.9;
    noiseSource.connect(noiseFilter);
    noiseFilter.connect(compressor);
    noiseSource.start(0);
    noiseSource.stop(stretchedDuration + tailSeconds);
  }

  source.start(0);
  const rendered = await offlineCtx.startRendering();
  return encodeAudioBufferToWav(rendered);
}
