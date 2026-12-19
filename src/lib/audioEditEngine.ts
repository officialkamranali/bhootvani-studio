/**
 * Pure client-side AudioBuffer editing helpers (Trim, Middle Cut with 20ms equal-power crossfade).
 * 100% local in-browser Web Audio processing — zero API calls.
 */

function createAudioBuffer(
  numChannels: number,
  length: number,
  sampleRate: number,
): AudioBuffer {
  const safeLength = Math.max(1, length);
  return new AudioBuffer({
    numberOfChannels: Math.max(1, numChannels),
    length: safeLength,
    sampleRate,
  });
}

/**
 * Applies a short edge fade-in and fade-out (default 8ms) to eliminate click/pop artifacts.
 */
function applyEdgeFades(buffer: AudioBuffer, fadeMs = 8): void {
  const fadeSamples = Math.min(
    Math.floor(buffer.length / 4),
    Math.floor((buffer.sampleRate * fadeMs) / 1000),
  );
  if (fadeSamples <= 1) return;

  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < fadeSamples; i++) {
      const ratio = i / fadeSamples;
      // Smooth sine fade curve
      const gain = Math.sin(ratio * (Math.PI / 2));
      data[i] *= gain;
      data[buffer.length - 1 - i] *= gain;
    }
  }
}

/**
 * Slices an AudioBuffer to keep only [startSec, endSec].
 */
export function trimAudioBuffer(
  buffer: AudioBuffer,
  startSec: number,
  endSec: number,
): AudioBuffer {
  const sampleRate = buffer.sampleRate;
  const clampedStart = Math.max(0, Math.min(startSec, buffer.duration));
  const clampedEnd = Math.max(clampedStart + 0.05, Math.min(endSec, buffer.duration));

  const startSample = Math.floor(clampedStart * sampleRate);
  const endSample = Math.min(buffer.length, Math.ceil(clampedEnd * sampleRate));
  const newLength = Math.max(1, endSample - startSample);

  const result = createAudioBuffer(buffer.numberOfChannels, newLength, sampleRate);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const src = buffer.getChannelData(c);
    const dst = result.getChannelData(c);
    dst.set(src.subarray(startSample, endSample));
  }

  applyEdgeFades(result, 8);
  return result;
}

/**
 * Cuts out [cutStartSec, cutEndSec] from the middle of an AudioBuffer and joins
 * the remaining left and right segments with a smooth equal-power crossfade
 * (default 20ms) so there is no audible click or pop at the splice point.
 */
export function removeMiddleSection(
  buffer: AudioBuffer,
  cutStartSec: number,
  cutEndSec: number,
  crossfadeMs = 20,
): AudioBuffer {
  const sampleRate = buffer.sampleRate;
  const startSample = Math.max(0, Math.min(buffer.length, Math.floor(cutStartSec * sampleRate)));
  const endSample = Math.max(startSample, Math.min(buffer.length, Math.ceil(cutEndSec * sampleRate)));

  const leftLen = startSample;
  const rightLen = buffer.length - endSample;

  if (leftLen <= 0 && rightLen <= 0) {
    return buffer;
  }
  if (leftLen <= 0) {
    return trimAudioBuffer(buffer, cutEndSec, buffer.duration);
  }
  if (rightLen <= 0) {
    return trimAudioBuffer(buffer, 0, cutStartSec);
  }

  const desiredFade = Math.floor((sampleRate * crossfadeMs) / 1000);
  const fadeSamples = Math.max(0, Math.min(desiredFade, leftLen, rightLen));
  const newLength = leftLen + rightLen - fadeSamples;

  const result = createAudioBuffer(buffer.numberOfChannels, newLength, sampleRate);

  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const src = buffer.getChannelData(c);
    const dst = result.getChannelData(c);

    // 1. Copy left section before the crossfade zone
    const leftSolid = leftLen - fadeSamples;
    if (leftSolid > 0) {
      dst.set(src.subarray(0, leftSolid), 0);
    }

    // 2. Equal-power crossfade overlap zone (20ms)
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / Math.max(1, fadeSamples - 1);
      const fadeOut = Math.cos(t * (Math.PI / 2));
      const fadeIn = Math.sin(t * (Math.PI / 2));
      const leftVal = src[leftSolid + i];
      const rightVal = src[endSample + i];
      dst[leftSolid + i] = leftVal * fadeOut + rightVal * fadeIn;
    }

    // 3. Copy remaining right section after the crossfade zone
    const rightTailStart = endSample + fadeSamples;
    if (rightTailStart < buffer.length) {
      dst.set(src.subarray(rightTailStart, buffer.length), leftLen);
    }
  }

  applyEdgeFades(result, 6);
  return result;
}
