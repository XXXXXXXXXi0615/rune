import { Navigate, useLocation, Link } from 'react-router-dom';
import { BodyWorkspace } from '@/components/health/BodyWorkspace';
import { HealthOverviewPanel } from '@/components/health/HealthOverviewPanel';
import '@/styles/moon-health.css';

const tabs = [{ path: '/health', label: '總覽' }, { path: '/health/body', label: '身體' }]

export function MoonHealthPage() {
  const { pathname } = useLocation()
  if (pathname === '/health/cycle' || pathname === '/health/period') return <Navigate to="/health" replace />
  if (pathname === '/health/body') return <section className="moon-health-page">
    <header className="moon-health-hero"><div><span>MOONHEALTH</span><h1>月潮健康</h1><p>身體紀錄安排在同一個清楚的資料邊界裡。</p></div></header>
    <nav className="moon-health-tabs" aria-label="月潮健康分類">{tabs.map(t => <Link key={t.path} className={pathname === t.path ? 'active' : ''} to={t.path}>{t.label}</Link>)}</nav>
    <BodyWorkspace />
  </section>
  return <section className="moon-health-page">
    <header className="moon-health-hero"><div><span>MOONHEALTH</span><h1>月潮健康</h1><p>身體紀錄安排在同一個清楚的資料邊界裡。</p></div></header>
    <nav className="moon-health-tabs" aria-label="月潮健康分類">{tabs.map(t => <Link key={t.path} className={pathname === t.path ? 'active' : ''} to={t.path}>{t.label}</Link>)}</nav>
    <HealthOverviewPanel />
  </section>
}
