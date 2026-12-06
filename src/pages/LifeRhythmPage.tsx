import { useMemo } from 'react'
import { BackButton } from '@/components/layout/BackButton'
import { LifeRhythmCenter } from '@/components/memory/LifeRhythmCenter'
import '@/styles/sleep.css'

export function LifeRhythmPage() {
  const language = useMemo(() => {
    try { return document.documentElement.lang || 'zh-TW' } catch { return 'zh-TW' }
  }, [])
  const isZh = language.startsWith('zh')

  return (
    <section id="sleep-view" className="view">
      <header className="memory-page-header">
        <BackButton to="/" />
        <div className="memory-page-heading">
          <h1>{isZh ? '生活節奏中心' : 'Life Rhythm Center'}</h1>
        </div>
        <div style={{ width: 44 }} />
      </header>

      <div className="sleep-page-container">
        <LifeRhythmCenter />
      </div>
    </section>
  )
}
