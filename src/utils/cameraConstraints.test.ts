import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCameraConstraintCandidates,
  formatCameraDeviceLabel,
  resolveCameraViewport,
} from './cameraConstraints';

test('resolveCameraViewport повертає 16:9 FHD за замовчуванням для десктопа', () => {
  const res = resolveCameraViewport('16:9', 1440, 900);
  assert.equal(res.aspect, '16:9');
  assert.equal(res.idealWidth, 1920);
  assert.equal(res.idealHeight, 1080);
});

test('resolveCameraViewport у режимі auto адаптується до смартфона, планшета й монітора', () => {
  assert.equal(resolveCameraViewport('auto', 375, 812).aspect, '3:4');
  assert.equal(resolveCameraViewport('auto', 768, 1024).aspect, '4:3');
  assert.equal(resolveCameraViewport('auto', 1440, 900).aspect, '16:9');
});

test('buildCameraConstraintCandidates додає резервний запуск { video: true } останнім кроком', () => {
  const list = buildCameraConstraintCandidates({
    facingMode: 'user',
    deviceId: 'usb-cam-1',
    idealWidth: 1920,
    idealHeight: 1080,
  });
  assert.equal(list.length, 5);
  assert.deepEqual(list[list.length - 1], { video: true, audio: false });
  assert.deepEqual((list[0].video as MediaTrackConstraints).deviceId, {
    exact: 'usb-cam-1',
  });
});

test('formatCameraDeviceLabel повертає зрозумілу назву без порожнього рядка', () => {
  assert.equal(formatCameraDeviceLabel('', 0), 'Камера 1');
  assert.equal(
    formatCameraDeviceLabel('Logitech HD Pro Webcam C920', 1),
    'Logitech HD Pro Webcam C920'
  );
});
