import { useCallback, useEffect, useState } from 'react';
import {
  buildCameraConstraintCandidates,
  formatCameraDeviceLabel,
  type CameraFacingMode,
} from '../utils/cameraConstraints';

export type DeviceAccessState =
  | 'unknown'
  | 'granted'
  | 'revoked'
  | 'denied'
  | 'unavailable';

export interface CameraDeviceOption {
  deviceId: string;
  label: string;
}

export interface CameraRequestOptions {
  facingMode?: CameraFacingMode;
  deviceId?: string;
  idealWidth?: number;
  idealHeight?: number;
}

export function useMediaPermissions() {
  const [micState, setMicState] = useState<DeviceAccessState>('unknown');
  const [cameraState, setCameraState] = useState<DeviceAccessState>('unknown');
  const [statusNote, setStatusNote] = useState('');
  const [videoDevices, setVideoDevices] = useState<CameraDeviceOption[]>([]);

  const refreshVideoDevices = useCallback(async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.enumerateDevices
    ) {
      return;
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: formatCameraDeviceLabel(d.label, idx),
        }));
      setVideoDevices(cams);
    } catch {
      // Ігноруємо обмеження переліку пристроїв
    }
  }, []);

  useEffect(() => {
    if (typeof navigator === 'undefined') return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMicState('unavailable');
      setCameraState('unavailable');
      return;
    }

    void refreshVideoDevices();
    const onDeviceChange = () => {
      void refreshVideoDevices();
    };
    navigator.mediaDevices.addEventListener?.('devicechange', onDeviceChange);

    if ('permissions' in navigator && navigator.permissions?.query) {
      void navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((res) => {
          if (res.state === 'granted') setMicState('granted');
          else if (res.state === 'denied') setMicState('denied');
        })
        .catch(() => undefined);

      void navigator.permissions
        .query({ name: 'camera' as PermissionName })
        .then((res) => {
          if (res.state === 'granted') setCameraState('granted');
          else if (res.state === 'denied') setCameraState('denied');
        })
        .catch(() => undefined);
    }

    return () => {
      navigator.mediaDevices.removeEventListener?.(
        'devicechange',
        onDeviceChange
      );
    };
  }, [refreshVideoDevices]);

  const requestMicAccess = useCallback(async (): Promise<MediaStream | null> => {
    setStatusNote('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicState('unavailable');
      setStatusNote('Мікрофон недоступний у цьому браузері або середовищі.');
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setMicState('granted');
      setStatusNote('Доступ до мікрофона надано.');
      return stream;
    } catch {
      setMicState('denied');
      setStatusNote(
        'Доступ до мікрофона відхилено. Дозвольте мікрофон у налаштуваннях браузера.'
      );
      return null;
    }
  }, []);

  const revokeMicAccess = useCallback((activeStream?: MediaStream | null) => {
    if (activeStream) {
      activeStream.getTracks().forEach((t) => t.stop());
    }
    setMicState('revoked');
    setStatusNote(
      'Доступ до мікрофона скасовано у застосунку (потік зупинено). Повністю заблокувати дозвіл сайту можна біля адресного рядка.'
    );
  }, []);

  const requestCameraAccess = useCallback(
    async (options?: CameraRequestOptions): Promise<MediaStream | null> => {
      setStatusNote('');
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraState('unavailable');
        setStatusNote('Камера недоступна у цьому браузері.');
        return null;
      }

      const candidates = buildCameraConstraintCandidates({
        facingMode: options?.facingMode ?? 'environment',
        deviceId: options?.deviceId || undefined,
        idealWidth: options?.idealWidth ?? 1920,
        idealHeight: options?.idealHeight ?? 1080,
      });

      let lastErr: unknown = null;
      for (let i = 0; i < candidates.length; i++) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia(
            candidates[i]
          );
          setCameraState('granted');
          await refreshVideoDevices();
          const usedFallback = i === candidates.length - 1;
          setStatusNote(
            usedFallback
              ? 'Доступ до камери надано (резервний режим сумісності драйвера).'
              : 'Доступ до камери надано.'
          );
          return stream;
        } catch (err) {
          lastErr = err;
          const errName =
            err && typeof err === 'object' && 'name' in err
              ? String((err as { name: string }).name)
              : '';
          if (
            errName === 'NotAllowedError' ||
            errName === 'PermissionDeniedError'
          ) {
            setCameraState('denied');
            setStatusNote(
              'Доступ до камери відхилено. Надайте дозвіл у браузері або завантажте фото.'
            );
            return null;
          }
        }
      }

      const lastErrName =
        lastErr && typeof lastErr === 'object' && 'name' in lastErr
          ? String((lastErr as { name: string }).name)
          : '';
      if (lastErrName === 'NotFoundError' || lastErrName === 'DevicesNotFoundError') {
        setCameraState('unavailable');
        setStatusNote(
          'Камеру не знайдено. Під’єднайте вебкамеру або завантажте готове фото.'
        );
      } else {
        setCameraState('denied');
        setStatusNote(
          'Не вдалося запустити камеру. Перевірте, чи не зайнята вона іншою програмою.'
        );
      }
      return null;
    },
    [refreshVideoDevices]
  );

  const revokeCameraAccess = useCallback((activeStream?: MediaStream | null) => {
    if (activeStream) {
      activeStream.getTracks().forEach((t) => t.stop());
    }
    setCameraState('revoked');
    setStatusNote(
      'Доступ до камери скасовано у застосунку (відеопотік вимкнено).'
    );
  }, []);

  return {
    micState,
    cameraState,
    videoDevices,
    statusNote,
    setStatusNote,
    refreshVideoDevices,
    requestMicAccess,
    revokeMicAccess,
    requestCameraAccess,
    revokeCameraAccess,
  };
}
