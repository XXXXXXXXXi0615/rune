import { WallpaperSettingsPanel } from '@/components/settings/WallpaperSettingsPanel';
import './AppearanceSettingsPage.css';

/** Background-only settings; existing appearance preferences remain owned by their stores. */
export function AppearanceSettingsPage() {
  return <div className="appearance-page" data-testid="appearance-settings-page">
    <WallpaperSettingsPanel />
  </div>;
}
