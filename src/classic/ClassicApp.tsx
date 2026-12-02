import { useState } from 'react';
import TranslateScreen from './TranslateScreen';
import LectureRecordScreen from './LectureRecordScreen';
import CameraScreen from './CameraScreen';

type ClassicTab = 'translate' | 'lecture' | 'camera';

export default function ClassicApp() {
  const [activeScreen, setActiveScreen] = useState<ClassicTab>('translate');

  return (
    <div className="classic-shell" data-testid="classic-version-shell">
      <div className="app-container">
        <nav className="nav-bar" aria-label="Класична навігація v1">
          <button
            type="button"
            className={`nav-button ${activeScreen === 'translate' ? 'active' : ''}`}
            onClick={() => setActiveScreen('translate')}
          >
            🌐 Перекладач
          </button>
          <button
            type="button"
            className={`nav-button ${activeScreen === 'lecture' ? 'active' : ''}`}
            onClick={() => setActiveScreen('lecture')}
          >
            🎙 Лекція
          </button>
          <button
            type="button"
            className={`nav-button ${activeScreen === 'camera' ? 'active' : ''}`}
            onClick={() => setActiveScreen('camera')}
          >
            📷 Камера
          </button>
        </nav>

        <main className="screen-content">
          {activeScreen === 'translate' && <TranslateScreen />}
          {activeScreen === 'lecture' && <LectureRecordScreen />}
          {activeScreen === 'camera' && <CameraScreen />}
        </main>
      </div>
    </div>
  );
}
