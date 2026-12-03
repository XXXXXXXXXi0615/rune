import { MoonGateReceptionSurface } from '@/components/reception/MoonGateReceptionSurface';
import './MoonGateReceptionPage.css';

interface MoonGateReceptionPageProps {
  ownerAuthorized: boolean;
}

export function MoonGateReceptionPage({ ownerAuthorized }: MoonGateReceptionPageProps) {
  return (
    <main className="reception-page">
      <div className="reception-stars" aria-hidden="true" />
      <MoonGateReceptionSurface ownerAuthorized={ownerAuthorized} presentation="page" />
    </main>
  );
}

