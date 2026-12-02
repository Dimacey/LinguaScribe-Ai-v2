import { ALL_LANGUAGES } from '../languages';

interface LanguageModalProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (langCode: string) => void;
  currentLangCode: string;
  modalTitle?: string;
}

export default function LanguageModal({
  visible,
  onClose,
  onSelect,
  currentLangCode,
  modalTitle = '🌐 Виберіть мову',
}: LanguageModalProps) {
  if (!visible) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <h2 className="modal-title">{modalTitle}</h2>
        <div className="language-list">
          {ALL_LANGUAGES.map((item) => {
            const isSelected = item.code === currentLangCode;
            return (
              <button
                key={item.code}
                type="button"
                className={`language-item ${isSelected ? 'selected' : ''}`}
                onClick={() => {
                  onSelect(item.code);
                  onClose();
                }}
              >
                {item.label || '[Без назви]'}
              </button>
            );
          })}
        </div>
        <button type="button" onClick={onClose} className="modal-close-btn">
          Закрити
        </button>
      </div>
    </div>
  );
}
