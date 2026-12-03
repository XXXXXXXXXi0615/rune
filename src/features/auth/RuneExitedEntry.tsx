import { Link } from 'react-router-dom';

/** Compatibility entry for devices that explicitly disabled authentication.
 * This surface neither enables authentication nor provisions credentials. */
export function RuneExitedEntry() {
  return <main className="rune-login-gate" data-testid="rune-exited-entry" aria-label="Rune 退出入口" style={{display:'grid',placeItems:'center',padding:24,boxSizing:'border-box'}}>
    <section className="rlg-panel" style={{position:'relative',width:'100%',maxWidth:380}}>
      <div className="rlg-greeting"><h1>已離開 Rune</h1></div>
      <p className="rlg-note">此裝置未啟用登入保護。你的資料與設定仍保留。</p>
      <p className="rlg-note">返回後仍會套用現有界限規則。</p>
      <Link className="rlg-cta" to="/">返回 Rune</Link>
    </section>
  </main>;
}
