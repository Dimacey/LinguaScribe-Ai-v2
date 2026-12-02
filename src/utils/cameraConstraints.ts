export type CameraViewportPreset = '16:9' | '4:3' | '3:4' | 'auto';
export type ResolvedCameraAspect = '16:9' | '4:3' | '3:4';
export type CameraFacingMode = 'environment' | 'user';

export interface CameraResolutionSpec {
  aspect: ResolvedCameraAspect;
  idealWidth: number;
  idealHeight: number;
  deviceHint: string;
}

export function resolveCameraViewport(
  preset: CameraViewportPreset,
  viewportWidth: number,
  viewportHeight: number
): CameraResolutionSpec {
  let effective: ResolvedCameraAspect;

  if (preset === 'auto') {
    if (viewportWidth < 640 && viewportHeight >= viewportWidth) {
      effective = '3:4';
    } else if (viewportWidth < 1024) {
      effective = '4:3';
    } else {
      effective = '16:9';
    }
  } else {
    effective = preset;
  }

  if (effective === '4:3') {
    return {
      aspect: '4:3',
      idealWidth: 1600,
      idealHeight: 1200,
      deviceHint: '4:3 · Планшет / аркуш',
    };
  }

  if (effective === '3:4') {
    return {
      aspect: '3:4',
      idealWidth: 1080,
      idealHeight: 1440,
      deviceHint: '3:4 · Смартфон / портрет',
    };
  }

  return {
    aspect: '16:9',
    idealWidth: 1920,
    idealHeight: 1080,
    deviceHint: '16:9 FHD · Монітор / ноутбук',
  };
}

export function buildCameraConstraintCandidates(params: {
  facingMode: CameraFacingMode;
  deviceId?: string;
  idealWidth?: number;
  idealHeight?: number;
}): MediaStreamConstraints[] {
  const width = params.idealWidth ?? 1920;
  const height = params.idealHeight ?? 1080;
  const candidates: MediaStreamConstraints[] = [];

  if (params.deviceId) {
    candidates.push({
      video: {
        deviceId: { exact: params.deviceId },
        width: { ideal: width },
        height: { ideal: height },
      },
      audio: false,
    });
    candidates.push({
      video: { deviceId: { exact: params.deviceId } },
      audio: false,
    });
  }

  candidates.push({
    video: {
      facingMode: { ideal: params.facingMode },
      width: { ideal: width },
      height: { ideal: height },
    },
    audio: false,
  });

  candidates.push({
    video: { facingMode: params.facingMode },
    audio: false,
  });

  // Автоматичний резервний запуск для нестандартних десктопних або USB-драйверів
  candidates.push({ video: true, audio: false });

  return candidates;
}

export function formatCameraDeviceLabel(
  label: string | undefined,
  index: number
): string {
  const trimmed = (label || '').trim();
  if (!trimmed) {
    return `Камера ${index + 1}`;
  }
  return trimmed;
}
