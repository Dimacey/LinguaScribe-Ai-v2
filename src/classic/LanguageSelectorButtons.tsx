import { getLanguageName } from '../languages';

interface LanguageSelectorButtonsProps {
  fromLang: string;
  toLang: string;
  onFromPress: () => void;
  onToPress: () => void;
  onSwapPress: () => void;
}

export default function LanguageSelectorButtons({
  fromLang,
  toLang,
  onFromPress,
  onToPress,
  onSwapPress,
}: LanguageSelectorButtonsProps) {
  const displayFromLang =
    typeof fromLang === 'string' ? getLanguageName(fromLang) : 'Невідомо';
  const displayToLang =
    typeof toLang === 'string' ? getLanguageName(toLang) : 'Невідомо';

  return (
    <div className="language-selection-container">
      <button
        type="button"
        className="language-button"
        onClick={onFromPress}
      >
        З: {displayFromLang}
      </button>

      <button
        type="button"
        className="swap-button"
        onClick={onSwapPress}
        aria-label="Поміняти мови місцями"
      >
        ⇄
      </button>

      <button
        type="button"
        className="language-button"
        onClick={onToPress}
      >
        На: {displayToLang}
      </button>
    </div>
  );
}
