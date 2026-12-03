import {
  ROADMAP_STATUSES,
  RUNE_DEVELOPMENT_ROADMAP,
  type RoadmapStatus,
} from '@/features/tidewatch/developmentRoadmap';
import './RuneDevelopmentRoadmap.css';

const STATUS_LABELS: Record<RoadmapStatus, string> = {
  DONE: '已完成',
  'IN PROGRESS': '施工中',
  PLANNED: '已規劃',
  BLOCKED: '受阻',
};

export function RuneDevelopmentRoadmap() {
  const totals = Object.fromEntries(
    ROADMAP_STATUSES.map(status => [
      status,
      RUNE_DEVELOPMENT_ROADMAP.filter(item => item.status === status).length,
    ]),
  ) as Record<RoadmapStatus, number>;

  return (
    <section className="tw-roadmap-section" aria-labelledby="tw-roadmap-heading" data-testid="development-roadmap">
      <details className="tw-roadmap-disclosure">
        <summary>
          <span className="tw-roadmap-summary-copy">
            <span className="tw-roadmap-kicker">VERIFIED DELIVERY STATUS</span>
            <strong id="tw-roadmap-heading">Rune Development Roadmap</strong>
          </span>
          <span className="tw-roadmap-summary-total">{RUNE_DEVELOPMENT_ROADMAP.length} 項</span>
          <span className="tw-roadmap-chevron" aria-hidden="true">⌄</span>
        </summary>

        <div className="tw-roadmap-content">
          <p className="tw-roadmap-intro">狀態僅依正式驗收、封版或阻塞紀錄人工維護。</p>

          <dl className="tw-roadmap-statuses" aria-label="Roadmap 狀態摘要">
            {ROADMAP_STATUSES.map(status => (
              <div key={status} data-status={status}>
                <dt>{status}</dt>
                <dd>{totals[status]}</dd>
              </div>
            ))}
          </dl>

          {totals['IN PROGRESS'] === 0 && (
            <p className="tw-roadmap-empty-status">目前沒有具備正式依據的施工中項目。</p>
          )}

          <ol className="tw-roadmap-list">
            {RUNE_DEVELOPMENT_ROADMAP.map(item => (
              <li key={item.id} data-roadmap-id={item.id} data-status={item.status}>
                <div className="tw-roadmap-item-head">
                  <span className="tw-roadmap-id">{item.id}</span>
                  <span className="tw-roadmap-badge">{item.status}</span>
                </div>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
                <div className="tw-roadmap-evidence">
                  <span>驗收依據</span>
                  <ul>
                    {item.evidence.map(evidence => (
                      <li key={evidence.reference}>
                        <strong>{evidence.label}</strong>
                        <code>{evidence.reference}</code>
                      </li>
                    ))}
                  </ul>
                </div>
              </li>
            ))}
          </ol>

          <p className="tw-roadmap-contract-note">
            <strong>{STATUS_LABELS.DONE}</strong> 只代表已具正式驗收；
            <strong>{STATUS_LABELS.BLOCKED}</strong> 不會自動降級為 {STATUS_LABELS.PLANNED}。
          </p>
        </div>
      </details>
    </section>
  );
}

