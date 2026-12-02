export const CLOUD_RUN_SAFE_UPLOAD_BYTES = 24 * 1024 * 1024;
export const MAX_CLIENT_AUDIO_WAV_BYTES = 22 * 1024 * 1024;

function writeAsciiString(view: DataView, offset: number, value: string): void {
  for (let i = 0; i < value.length; i += 1) {
    view.setUint8(offset + i, value.charCodeAt(i));
  }
}

function encodeMonoWav(samples: Float32Array, sampleRate: number): Blob {
  const byteLength = 44 + samples.length * 2;
  const buffer = new ArrayBuffer(byteLength);
  const view = new DataView(buffer);

  writeAsciiString(view, 0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeAsciiString(view, 8, 'WAVE');
  writeAsciiString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAsciiString(view, 36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(
      offset,
      clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff,
      true
    );
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export interface PreparedMediaUpload {
  blob: Blob;
  mimeType: string;
  extractedAudioOnly: boolean;
}

/**
 * Для невеликих відео (<= 24 МБ) повертає вихідний файл як є.
 * Для більших файлів витягує моно-аудіодоріжку 16 кГц WAV у браузері,
 * щоб надійно пройти через ліміт запитів Cloud Run (32 МБ).
 */
export async function prepareVideoPayloadForUpload(
  file: File
): Promise<PreparedMediaUpload> {
  const baseMime = (file.type || 'video/mp4').split(';')[0] || 'video/mp4';

  if (file.size <= CLOUD_RUN_SAFE_UPLOAD_BYTES) {
    return {
      blob: file,
      mimeType: baseMime,
      extractedAudioOnly: false,
    };
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;

  if (!AudioCtx) {
    throw new Error(
      'Файл перевищує 24 МБ (ліміт Cloud Run), а браузер не підтримує локальне вилучення аудіодоріжки.'
    );
  }

  const ctx = new AudioCtx();
  try {
    const rawBuffer = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(rawBuffer.slice(0));

    const targetRate = 16_000;
    const targetLength = Math.max(
      1,
      Math.ceil(decoded.duration * targetRate)
    );
    const offline = new OfflineAudioContext(1, targetLength, targetRate);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start(0);

    const rendered = await offline.startRendering();
    const monoSamples = rendered.getChannelData(0);
    const wavBlob = encodeMonoWav(monoSamples, targetRate);

    if (wavBlob.size > MAX_CLIENT_AUDIO_WAV_BYTES) {
      throw new Error(
        'Тривалість відео завелика навіть після стиснення аудіодоріжки (> 22 МБ). Оберіть коротший фрагмент.'
      );
    }

    return {
      blob: wavBlob,
      mimeType: 'audio/wav',
      extractedAudioOnly: true,
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes('МБ')) {
      throw error;
    }
    throw new Error(
      'Відеофайл перевищує 24 МБ, і не вдалося вилучити аудіодоріжку в браузері. Стисніть відео або оберіть файл до 24 МБ.'
    );
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

export async function createDemoVideoFile(): Promise<File | null> {
  if (
    typeof document === 'undefined' ||
    typeof MediaRecorder === 'undefined'
  ) {
    return null;
  }

  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof canvas.captureStream !== 'function') {
    return null;
  }

  const stream = canvas.captureStream(15);
  const preferredMime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
    ? 'video/webm;codecs=vp8'
    : MediaRecorder.isTypeSupported('video/webm')
      ? 'video/webm'
      : '';

  if (!preferredMime) {
    return null;
  }

  const recorder = new MediaRecorder(stream, { mimeType: preferredMime });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };

  let frame = 0;
  const drawFrame = () => {
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const progress = (frame % 105) / 105;
    ctx.fillStyle = '#4F46E5';
    ctx.fillRect(36, 48, 8, 64);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('LinguaScribe AI · Video Studio', 60, 76);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '16px sans-serif';
    ctx.fillText('Демонстраційний ролик із двомовними субтитрами', 60, 108);

    ctx.fillStyle = '#1E293B';
    ctx.fillRect(60, 160, 520, 10);
    ctx.fillStyle = '#14B8A6';
    ctx.fillRect(60, 160, Math.round(520 * progress), 10);

    ctx.fillStyle = '#CBD5E1';
    ctx.font = '15px monospace';
    ctx.fillText(
      `00:00:0${Math.min(7, Math.floor((frame / 15)))} · WebVTT / SRT`,
      60,
      210
    );
    frame += 1;
  };

  drawFrame();
  const intervalId = window.setInterval(drawFrame, 66);

  return new Promise<File | null>((resolve) => {
    recorder.onstop = () => {
      window.clearInterval(intervalId);
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks, { type: 'video/webm' });
      resolve(
        new File([blob], 'linguascribe-demo-clip.webm', { type: 'video/webm' })
      );
    };
    recorder.onerror = () => {
      window.clearInterval(intervalId);
      stream.getTracks().forEach((t) => t.stop());
      resolve(null);
    };

    recorder.start(200);
    window.setTimeout(() => {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    }, 3100);
  });
}
