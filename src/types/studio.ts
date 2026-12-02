import type {
  CameraFacingMode,
  CameraViewportPreset,
} from '../utils/cameraConstraints';
import type { DialogueTurnItem, FlashcardItem } from '../utils/backup';
import type { SubtitleCue, SubtitleDisplayMode } from '../utils/subtitles';

export type StudioTab =
  | 'translate'
  | 'lecture'
  | 'camera'
  | 'dialogue'
  | 'video'
  | 'library';

export interface TranslatorDraft {
  sourceLang: string;
  targetLang: string;
  tone: string;
  sourceText: string;
  translatedText: string;
}

export interface LectureDraft {
  sourceLang: string;
  targetLang: string;
  transcript: string;
  translatedText: string;
  summary: string;
  generatedCards: Array<Omit<FlashcardItem, 'id' | 'mastered' | 'createdAt'>>;
  cardsSaved: boolean;
}

export interface CameraDraft {
  sourceLang: string;
  targetLang: string;
  viewportPreset: CameraViewportPreset;
  facingMode: CameraFacingMode;
  selectedDeviceId: string;
  capturedPhotoUrl: string | null;
  recognizedText: string;
  translatedText: string;
}

export interface DialogueDraft {
  langA: string;
  langB: string;
  autoSpeak: boolean;
  turns: DialogueTurnItem[];
}

export interface VideoSubtitleProject {
  id: string;
  fileName: string;
  sourceLang: string;
  targetLang: string;
  durationSec?: number;
  status: 'ready' | 'demo' | 'error';
  provider: string;
  cues: SubtitleCue[];
  createdAt: string;
}

export interface VideoDraft {
  sourceLang: string;
  targetLang: string;
  displayMode: SubtitleDisplayMode;
  activeProjectId: string | null;
  recentProjects: VideoSubtitleProject[];
}

export interface StudioDrafts {
  translator: TranslatorDraft;
  lecture: LectureDraft;
  camera: CameraDraft;
  dialogue: DialogueDraft;
  video: VideoDraft;
}
