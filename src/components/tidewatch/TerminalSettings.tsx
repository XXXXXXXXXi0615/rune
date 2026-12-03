import { TerminalWallpaperSettings } from './TerminalWallpaperSettings';
import { TerminalTextEffectSettings } from './TerminalTextEffects';
import { t } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';

export function TerminalSettings() {
  const language = useAppStore(state => state.language);
  const copy = (key: string) => t(`terminal.${key}`, language);
  return <div className="terminal-display-settings">
    <TerminalTextEffectSettings copy={copy} />
    <TerminalWallpaperSettings copy={copy} />
  </div>;
}
