export type NarratorSettings = {
  /** Voice pitch shift in semitones (-6 to +2). Lower = deeper, heavier horror voice. */
  pitchSemitones: number;
  /** Stronger Noise Reduction strength (0..100). Drives HPF + 50Hz Notch + LPF + Auto-Floor Noise Gate. */
  noiseReduction: number;
  /** Low-shelf bass boost around 120 Hz (dB, 0 to +15). */
  bassBoostDb: number;
  /** Presence / crispness peaking EQ around 3.4 kHz (dB, 0 to +8). */
  presenceDb: number;
  /** Studio compression amount (0..100). */
  compression: number;
  /** Dark hall / cave reverb wet mix (0..75). */
  reverbMix: number;
};

export type NarratorPresetId =
  | "clean_narrator"
  | "deep_horror"
  | "dark_hall"
  | "raw";

export type NarratorPreset = {
  id: NarratorPresetId;
  label: string;
  hindiLabel: string;
  settings: NarratorSettings;
};

export const NARRATOR_PRESETS: NarratorPreset[] = [
  {
    id: "clean_narrator",
    label: "Clean Narrator",
    hindiLabel: "Saaf storytelling",
    settings: {
      pitchSemitones: 0,
      noiseReduction: 55,
      bassBoostDb: 4,
      presenceDb: 4,
      compression: 75,
      reverbMix: 8,
    },
  },
  {
    id: "deep_horror",
    label: "Deep Horror Storyteller",
    hindiLabel: "Bhaari darawni aawaz",
    settings: {
      pitchSemitones: -2.5,
      noiseReduction: 65,
      bassBoostDb: 12,
      presenceDb: 4,
      compression: 85,
      reverbMix: 28,
    },
  },
  {
    id: "dark_hall",
    label: "Dark Hall Narration",
    hindiLabel: "Haveli / Andhera hall",
    settings: {
      pitchSemitones: -1.5,
      noiseReduction: 58,
      bassBoostDb: 10,
      presenceDb: 3.5,
      compression: 75,
      reverbMix: 50,
    },
  },
  {
    id: "raw",
    label: "Raw / Original",
    hindiLabel: "Bina effect",
    settings: {
      pitchSemitones: 0,
      noiseReduction: 0,
      bassBoostDb: 0,
      presenceDb: 0,
      compression: 0,
      reverbMix: 0,
    },
  },
];

export type NoiseReductionParams = {
  enabled: boolean;
  highPassHz: number;
  notch50Hz: boolean;
  lowPassHz: number;
  floorDb: number;
  gateFloorGain: number;
  thresholdMultiplier: number;
};

export function getNoiseReductionParams(noiseReduction: number): NoiseReductionParams {
  const strength = Math.max(0, Math.min(100, noiseReduction)) / 100;
  if (strength <= 0.005) {
    return {
      enabled: false,
      highPassHz: 10,
      notch50Hz: false,
      lowPassHz: 20000,
      floorDb: 0,
      gateFloorGain: 1,
      thresholdMultiplier: 1,
    };
  }

  // Low-cut high-pass ramps cleanly from 55 Hz up to 160 Hz (cuts fan/AC rumble & mic thumps)
  const highPassHz = Math.round(55 + strength * 105);
  // India 50 Hz AC power hum notch activates whenever Noise Reduction > 40%
  const notch50Hz = noiseReduction > 40;
  // Gentle high-cut low-pass ramps from 11.5 kHz down to 6.5 kHz (cuts sharp hiss/static)
  const lowPassHz = Math.round(11500 - strength * 5000);
  // Deep gate attenuation: -12 dB at low strength down to -60 dB (near silent) at 100%
  const floorDb = -(12 + strength * 48);
  const gateFloorGain = Math.pow(10, floorDb / 20);
  // Multiplier above auto-detected quietest-10% RMS noise floor
  const thresholdMultiplier = 1.2 + strength * 2.8;

  return {
    enabled: true,
    highPassHz,
    notch50Hz,
    lowPassHz,
    floorDb: Math.round(floorDb),
    gateFloorGain,
    thresholdMultiplier,
  };
}

export type DenoiseResult = {
  buffer: AudioBuffer;
  detectedFloorDb: number;
  gatedPercent: number;
};

/**
 * Real offline sample-level noise cleanup pass executed FIRST in the signal chain
 * (before Bass Boost, Presence Boost, Compressor, and Reverb):
 *   1. High-Pass filter (up to 160 Hz) removes fan/AC rumble & wind thumps.
 *   2. 50 Hz Notch filter (>40% strength) strips India AC power hum.
 *   3. Low-Pass filter (down to 6.5 kHz) reduces sharp hiss/static.
 *   4. Auto Noise Floor Detection samples the quietest 10% of RMS frames.
 *   5. True smooth Noise Gate / Expander mutes noise frames with 15ms attack/release.
 */
export async function createDenoisedAudioBuffer(
  sourceBuffer: AudioBuffer,
  noiseReduction: number,
): Promise<DenoiseResult> {
  const nr = getNoiseReductionParams(noiseReduction);
  if (!nr.enabled) {
    return {
      buffer: sourceBuffer,
      detectedFloorDb: -96,
      gatedPercent: 0,
    };
  }

  // Step 1: Pre-filter with OfflineAudioContext (HPF -> optional 50Hz Notch -> LPF)
  const offlineCtx = new OfflineAudioContext(
    sourceBuffer.numberOfChannels,
    sourceBuffer.length,
    sourceBuffer.sampleRate,
  );
  const srcNode = offlineCtx.createBufferSource();
  srcNode.buffer = sourceBuffer;

  const hpf = offlineCtx.createBiquadFilter();
  hpf.type = "highpass";
  hpf.frequency.value = nr.highPassHz;
  hpf.Q.value = 0.72;

  let tail: AudioNode = hpf;
  srcNode.connect(hpf);

  if (nr.notch50Hz) {
    const notch50 = offlineCtx.createBiquadFilter();
    notch50.type = "notch";
    notch50.frequency.value = 50;
    notch50.Q.value = 6.5;
    tail.connect(notch50);
    tail = notch50;

    // Gentle second-harmonic 100 Hz buzz trim when NR is strong (>70%)
    if (noiseReduction > 70) {
      const notch100 = offlineCtx.createBiquadFilter();
      notch100.type = "notch";
      notch100.frequency.value = 100;
      notch100.Q.value = 8.0;
      tail.connect(notch100);
      tail = notch100;
    }
  }

  const lpf = offlineCtx.createBiquadFilter();
  lpf.type = "lowpass";
  lpf.frequency.value = nr.lowPassHz;
  lpf.Q.value = 0.7;

  tail.connect(lpf);
  lpf.connect(offlineCtx.destination);
  srcNode.start(0);

  const filtered = await offlineCtx.startRendering();

  // Step 2: Auto Noise Floor Detection across 10ms RMS frames
  const sampleRate = filtered.sampleRate;
  const numChannels = filtered.numberOfChannels;
  const length = filtered.length;
  const frameSamples = Math.max(1, Math.floor(sampleRate * 0.01)); // 10ms frames
  const numFrames = Math.max(1, Math.ceil(length / frameSamples));

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(filtered.getChannelData(c));
  }

  const frameRms = new Float32Array(numFrames);
  for (let f = 0; f < numFrames; f++) {
    const start = f * frameSamples;
    const end = Math.min(length, start + frameSamples);
    let sumSq = 0;
    let count = 0;
    for (let i = start; i < end; i++) {
      let maxSample = 0;
      for (let c = 0; c < numChannels; c++) {
        const s = Math.abs(channels[c][i]);
        if (s > maxSample) maxSample = s;
      }
      sumSq += maxSample * maxSample;
      count++;
    }
    frameRms[f] = count > 0 ? Math.sqrt(sumSq / count) : 0;
  }

  // Sort energies to find the quietest 10% (noise floor) and 90th percentile (speech level)
  const sorted = Array.from(frameRms).sort((a, b) => a - b);
  const quietCount = Math.max(1, Math.floor(sorted.length * 0.1));
  let quietSum = 0;
  for (let i = 0; i < quietCount; i++) {
    quietSum += sorted[i];
  }
  const noiseFloorRms = quietSum / quietCount;
  const speechRefRms = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))] || 0.1;

  // Threshold scales cleanly above the detected noise floor, safely capped below speech peaks
  const rawThreshold = Math.max(noiseFloorRms, 0.0008) * nr.thresholdMultiplier;
  const maxSafeThreshold = Math.max(noiseFloorRms * 1.15, speechRefRms * 0.42);
  const gateThresholdRms = Math.min(rawThreshold, maxSafeThreshold);

  const detectedFloorDb = Math.max(
    -96,
    Math.round(20 * Math.log10(Math.max(1e-5, noiseFloorRms))),
  );

  // Step 3: Build per-frame open/closed target gain + sample-level 15ms attack/release smoothing
  const strength = Math.max(0, Math.min(100, noiseReduction)) / 100;
  const attackSamples = Math.max(1, Math.floor(sampleRate * 0.015)); // 15ms fast fade-in
  const releaseSamples = Math.max(1, Math.floor(sampleRate * (0.015 + strength * 0.045))); // 15-60ms smooth fade-out
  const attackCoeff = 1 - Math.exp(-3 / attackSamples);
  const releaseCoeff = 1 - Math.exp(-3 / releaseSamples);
  const holdFrames = Math.round(5 + (1 - strength) * 3); // 50-80ms hold keeps trailing syllables intact

  const frameTargets = new Float32Array(numFrames);
  let holdLeft = 0;
  let gatedFrames = 0;

  for (let f = 0; f < numFrames; f++) {
    const rms = frameRms[f];
    if (rms >= gateThresholdRms) {
      frameTargets[f] = 1.0;
      holdLeft = holdFrames;
    } else if (holdLeft > 0) {
      frameTargets[f] = 1.0;
      holdLeft--;
    } else {
      // Smooth expander curve below threshold (eliminates harsh abrupt cuts on soft breaths)
      const ratio = rms / Math.max(1e-6, gateThresholdRms);
      const knee = Math.pow(Math.max(0, Math.min(1, ratio)), 2.2 + strength * 1.8);
      frameTargets[f] = nr.gateFloorGain + (1 - nr.gateFloorGain) * knee;
      if (frameTargets[f] < 0.25) gatedFrames++;
    }
  }

  // Apply smoothed gain directly to every sample in every channel
  let currentGain = frameTargets[0] ?? nr.gateFloorGain;
  for (let i = 0; i < length; i++) {
    const f = Math.min(numFrames - 1, Math.floor(i / frameSamples));
    const target = frameTargets[f];
    const coeff = target > currentGain ? attackCoeff : releaseCoeff;
    currentGain += (target - currentGain) * coeff;

    for (let c = 0; c < numChannels; c++) {
      channels[c][i] *= currentGain;
    }
  }

  const gatedPercent = Math.round((gatedFrames / Math.max(1, numFrames)) * 100);

  return {
    buffer: filtered,
    detectedFloorDb,
    gatedPercent,
  };
}

export type NarratorGraphNodes = {
  bassShelf: BiquadFilterNode;
  presencePeak: BiquadFilterNode;
  compressor: DynamicsCompressorNode;
  makeupGain: GainNode;
  dryGain: GainNode;
  wetGain: GainNode;
  bypassGain: GainNode;
  enhancedGain: GainNode;
  convolver: ConvolverNode;
  wetLowpass: BiquadFilterNode;
  limiter: DynamicsCompressorNode;
  outputGain: GainNode;
};

export function semitonesToPlaybackRate(semitones: number): number {
  const clamped = Math.max(-6, Math.min(2, semitones));
  return Math.pow(2, clamped / 12);
}

/**
 * Generates a long, dark, cinematic hall impulse response (~3.6s) with layered
 * early reflections and smooth exponential tail so hall echo reads unmistakably.
 */
function createDarkHallImpulse(
  ctx: BaseAudioContext,
  durationSeconds = 3.6,
  decay = 1.95,
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSeconds);
  const impulse = ctx.createBuffer(2, length, sampleRate);

  const earlyTapTimes = [0.032, 0.058, 0.094, 0.145, 0.21];

  for (let c = 0; c < 2; c++) {
    const data = impulse.getChannelData(c);
    const channelOffset = c === 0 ? 1 : -1;

    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, decay);
      const attack = Math.min(1, i / (sampleRate * 0.022));
      const noise = Math.random() * 2 - 1;
      data[i] = noise * env * attack * 0.72;
    }

    for (let k = 0; k < earlyTapTimes.length; k++) {
      const tapIndex = Math.floor(
        (earlyTapTimes[k] + k * 0.004 * channelOffset) * sampleRate,
      );
      if (tapIndex > 0 && tapIndex < length) {
        data[tapIndex] += (0.55 - k * 0.08) * (k % 2 === 0 ? 1 : -1);
      }
    }
  }

  return impulse;
}

/**
 * Normalizes peak amplitude to targetPeak (~0.94 / -0.5 dBFS) so the enhanced
 * narrator voice sounds rich, loud, and broadcast-ready on export.
 */
function normalizeAudioBuffer(buffer: AudioBuffer, targetPeak = 0.94): AudioBuffer {
  let maxAbs = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i++) {
      const abs = Math.abs(data[i]);
      if (abs > maxAbs) maxAbs = abs;
    }
  }

  if (maxAbs < 0.001) return buffer;

  const gain = Math.min(4.0, targetPeak / maxAbs);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.max(-1, Math.min(1, data[i] * gain));
    }
  }
  return buffer;
}

export function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: "audio/wav" });
}

export async function decodeAudioBlob(blob: Blob): Promise<AudioBuffer> {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    return await ctx.decodeAudioData(arrayBuffer);
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

export function applyNarratorSettingsToNodes(
  nodes: NarratorGraphNodes,
  settings: NarratorSettings,
  bypassEnhanced: boolean,
  currentTime?: number,
): void {
  const t = currentTime ?? 0;
  const setParam = (param: AudioParam, value: number) => {
    if (currentTime !== undefined) {
      param.setTargetAtTime(value, t, 0.025);
    } else {
      param.value = value;
    }
  };

  // Deep narrator bass shelf (120 Hz, up to +15 dB)
  setParam(nodes.bassShelf.gain, settings.bassBoostDb);

  // Crispness / presence boost (3.4 kHz for Hindi consonant cut-through)
  setParam(nodes.presencePeak.gain, settings.presenceDb);

  // Broadcast-style studio compressor + generous makeup gain
  const compNorm = Math.max(0, Math.min(1, settings.compression / 100));
  if (compNorm <= 0.01) {
    setParam(nodes.compressor.threshold, 0);
    setParam(nodes.compressor.ratio, 1);
    setParam(nodes.makeupGain.gain, 1.0);
  } else {
    setParam(nodes.compressor.threshold, -10 - compNorm * 24);
    setParam(nodes.compressor.ratio, 2.0 + compNorm * 7.0);
    setParam(nodes.makeupGain.gain, 1.15 + compNorm * 0.95);
  }

  // Deep Hall / Dark Cave Reverb wet/dry balance (up to 75% wet)
  const wetRatio = Math.max(0, Math.min(0.75, settings.reverbMix / 100));
  setParam(nodes.dryGain.gain, 1 - wetRatio * 0.28);
  setParam(nodes.wetGain.gain, wetRatio * 1.15);

  // Instant click-free A/B switch
  setParam(nodes.bypassGain.gain, bypassEnhanced ? 1 : 0);
  setParam(nodes.enhancedGain.gain, bypassEnhanced ? 0 : 1);
}

/**
 * Builds the post-denoise enhancement chain:
 *   - rawSource -> bypassGain -> outputGain (Original / Raw A/B path)
 *   - cleanSource (already denoised offline!) -> Bass -> Presence -> Compressor -> Makeup -> Dark Hall Reverb -> Limiter -> enhancedGain -> outputGain
 */
export function buildDualNarratorGraph(
  ctx: BaseAudioContext,
  rawSource: AudioNode | null,
  cleanSource: AudioNode,
  settings: NarratorSettings,
  bypassEnhanced: boolean,
): NarratorGraphNodes {
  const bassShelf = ctx.createBiquadFilter();
  bassShelf.type = "lowshelf";
  bassShelf.frequency.value = 120;

  const presencePeak = ctx.createBiquadFilter();
  presencePeak.type = "peaking";
  presencePeak.frequency.value = 3400;
  presencePeak.Q.value = 1.0;

  const compressor = ctx.createDynamicsCompressor();
  compressor.knee.value = 12;
  compressor.attack.value = 0.006;
  compressor.release.value = 0.14;

  const makeupGain = ctx.createGain();

  const convolver = ctx.createConvolver();
  convolver.buffer = createDarkHallImpulse(ctx, 3.6, 1.95);

  const wetLowpass = ctx.createBiquadFilter();
  wetLowpass.type = "lowpass";
  wetLowpass.frequency.value = 2250;

  const dryGain = ctx.createGain();
  const wetGain = ctx.createGain();

  const bypassGain = ctx.createGain();
  const enhancedGain = ctx.createGain();

  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -1.8;
  limiter.knee.value = 2;
  limiter.ratio.value = 18;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.08;

  const outputGain = ctx.createGain();
  outputGain.gain.value = 0.98;

  if (rawSource) {
    rawSource.connect(bypassGain);
    bypassGain.connect(outputGain);
  }

  // Noise Reduction has ALREADY been baked into `cleanSource` before EQ/Compression/Reverb!
  cleanSource.connect(bassShelf);
  bassShelf.connect(presencePeak);
  presencePeak.connect(compressor);
  compressor.connect(makeupGain);

  makeupGain.connect(dryGain);
  dryGain.connect(enhancedGain);

  makeupGain.connect(convolver);
  convolver.connect(wetLowpass);
  wetLowpass.connect(wetGain);
  wetGain.connect(enhancedGain);

  enhancedGain.connect(limiter);
  limiter.connect(outputGain);
  outputGain.connect(ctx.destination);

  const nodes: NarratorGraphNodes = {
    bassShelf,
    presencePeak,
    compressor,
    makeupGain,
    dryGain,
    wetGain,
    bypassGain,
    enhancedGain,
    convolver,
    wetLowpass,
    limiter,
    outputGain,
  };

  applyNarratorSettingsToNodes(nodes, settings, bypassEnhanced);
  return nodes;
}

export async function renderEnhancedNarratorWav(
  rawBuffer: AudioBuffer,
  settings: NarratorSettings,
  precomputedCleanBuffer?: AudioBuffer,
): Promise<Blob> {
  // Step 1: Denoise FIRST before any bass boost, presence boost, compression, or reverb
  const cleanBuffer =
    precomputedCleanBuffer ??
    (await createDenoisedAudioBuffer(rawBuffer, settings.noiseReduction)).buffer;

  const rate = semitonesToPlaybackRate(settings.pitchSemitones);
  const stretchedDuration = cleanBuffer.duration / rate;
  const tailSeconds = settings.reverbMix > 0 ? 3.8 : 0.2;
  const totalFrames = Math.ceil(
    (stretchedDuration + tailSeconds) * cleanBuffer.sampleRate,
  );
  const offlineCtx = new OfflineAudioContext(
    2,
    totalFrames,
    cleanBuffer.sampleRate,
  );

  const source = offlineCtx.createBufferSource();
  source.buffer = cleanBuffer;
  source.playbackRate.value = rate;
  buildDualNarratorGraph(offlineCtx, null, source, settings, false);
  source.start(0);

  const rendered = await offlineCtx.startRendering();

  const isRaw =
    settings.pitchSemitones === 0 &&
    settings.noiseReduction === 0 &&
    settings.bassBoostDb === 0 &&
    settings.presenceDb === 0 &&
    settings.compression === 0 &&
    settings.reverbMix === 0;

  const finalBuffer = isRaw ? rendered : normalizeAudioBuffer(rendered, 0.94);
  return encodeAudioBufferToWav(finalBuffer);
}
