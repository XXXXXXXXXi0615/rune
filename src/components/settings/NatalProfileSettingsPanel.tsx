import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { AppButton, AppSelect, AppSwitch } from '@/components/ui/AppPrimitives';
import { deviceCalendarTimezone, HEAVENLY_STEMS } from '@/calendar/core';
import {
  createBirthNatalProfile,
  createDayMasterProfile,
  createManualNatalProfile,
  type BirthCalendar,
  type BirthTimeAccuracy,
  type NatalSource,
} from '@/features/celestial/natalProfile';
import { celestialPreferencesFor, useNatalProfileStore } from '@/features/celestial/useNatalProfileStore';
import { useAppStore } from '@/store/useAppStore';
import './NatalProfileSettingsPanel.css';

const SOURCE_LABELS: Record<NatalSource, string> = {
  birth: '出生資料計算', manual: '手動八字', imported: '圖片匯入', 'day-master-only': '簡易日主',
};
const ELEMENT_LABELS = { wood: '木', fire: '火', earth: '土', metal: '金', water: '水' } as const;

const today = () => new Date().toISOString().slice(0, 10);

export function NatalProfileSettingsPanel() {
  const profileId = useAppStore((state) => state.auth.localIdentity?.profileId ?? 'local-profile');
  const profile = useNatalProfileStore((state) => state.profiles[profileId] ?? null);
  const preferences = useNatalProfileStore((state) => celestialPreferencesFor(state, profileId));
  const saveProfile = useNatalProfileStore((state) => state.saveProfile);
  const deleteProfile = useNatalProfileStore((state) => state.deleteProfile);
  const updatePreferences = useNatalProfileStore((state) => state.updatePreferences);

  const [mode, setMode] = useState<Exclude<NatalSource, 'imported'>>('birth');
  const [calendar, setCalendar] = useState<BirthCalendar>('solar');
  const [date, setDate] = useState(today);
  const [leapMonth, setLeapMonth] = useState(false);
  const [time, setTime] = useState('12:00');
  const [accuracy, setAccuracy] = useState<BirthTimeAccuracy>('exact');
  const [city, setCity] = useState('');
  const [timeZone, setTimeZone] = useState(deviceCalendarTimezone);
  const [dayBoundary, setDayBoundary] = useState<'midnight' | 'late-zi'>('midnight');
  const [yearPillar, setYearPillar] = useState('');
  const [monthPillar, setMonthPillar] = useState('');
  const [dayPillar, setDayPillar] = useState('');
  const [hourPillar, setHourPillar] = useState('');
  const [dayMaster, setDayMaster] = useState('甲');
  const [message, setMessage] = useState<string | null>(null);
  const [deleteArmed, setDeleteArmed] = useState(false);

  useEffect(() => {
    if (!profile) return;
    if (profile.source !== 'imported') setMode(profile.source);
    setTimeZone(profile.calculationConvention.calendarTimeZone);
    setDayBoundary(profile.calculationConvention.dayBoundary);
    setDayMaster(profile.dayMaster);
    if (profile.source === 'birth') {
      setCalendar(profile.birthCalendar ?? 'solar');
      setDate(profile.birthDate ?? today());
      setLeapMonth(Boolean(profile.birthLunarLeapMonth));
      setTime(profile.birthTime ?? '12:00');
      setAccuracy(profile.birthTimeAccuracy ?? 'unknown');
      setCity(profile.birthLocation?.city ?? '');
    }
    if (profile.source === 'manual') {
      setYearPillar(profile.fourPillars.year ?? '');
      setMonthPillar(profile.fourPillars.month ?? '');
      setDayPillar(profile.fourPillars.day ?? '');
      setHourPillar(profile.fourPillars.hour ?? '');
    }
  }, [profile]);

  const profilePillars = useMemo(() => profile ? Object.values(profile.fourPillars).map((value) => value ?? '未知').join('　') : '', [profile]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setMessage(null);
    try {
      const createdAt = profile?.createdAt;
      const next = mode === 'birth'
        ? createBirthNatalProfile(profileId, {
          calendar, date, lunarLeapMonth: leapMonth,
          time: accuracy === 'unknown' ? null : time,
          timeAccuracy: accuracy, city, timeZone, dayBoundary,
        }, new Date(), createdAt)
        : mode === 'manual'
          ? createManualNatalProfile(profileId, {
            year: yearPillar, month: monthPillar, day: dayPillar,
            hour: hourPillar.trim() || null, timeZone, dayBoundary,
          }, new Date(), createdAt)
          : createDayMasterProfile(profileId, dayMaster, timeZone, new Date(), createdAt);
      saveProfile(next);
      setDeleteArmed(false);
      setMessage('本命資料已保存在這台裝置。');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '無法建立本命資料');
    }
  };

  const exportProfile = () => {
    if (!profile) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(profile, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `rune-natal-profile-${profile.profileId}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return <div className="settings-module-stack natal-settings" data-testid="natal-profile-settings">
    <div className="settings-info-block">
      <strong>本命命盤 · 本機資料</strong>
      <p>出生城市只用於辨識歷史時區；目前採民用時間，不使用 GPS，也不啟用真太陽時。出生資料不會跨 App 同步。</p>
    </div>

    {profile && <section className="natal-profile-summary" aria-label="已保存的本命資料">
      <div><span>資料來源</span><strong>{SOURCE_LABELS[profile.source]}</strong></div>
      <div><span>本命日主</span><strong>{profile.dayMaster} · {ELEMENT_LABELS[profile.dayMasterElement]}</strong></div>
      {profile.source !== 'day-master-only' && <div><span>四柱</span><strong>{profilePillars}</strong></div>}
      <small>引擎 {profile.engineVersion} · 更新 {new Date(profile.updatedAt).toLocaleString('zh-TW')}</small>
    </section>}

    <form className="natal-form" onSubmit={onSubmit}>
      <fieldset className="natal-mode-picker">
        <legend>資料建立方式</legend>
        <div>
          {([['birth', '出生資料'], ['manual', '手動八字'], ['day-master-only', '簡易模式']] as const).map(([value, label]) =>
            <button key={value} type="button" className={mode === value ? 'is-active' : ''} aria-pressed={mode === value} onClick={() => setMode(value)}>{label}</button>)}
        </div>
      </fieldset>

      {mode === 'birth' && <div className="natal-form-grid">
        <label>曆法<AppSelect value={calendar} onChange={(event) => setCalendar(event.target.value as BirthCalendar)}><option value="solar">公曆</option><option value="lunar">農曆</option></AppSelect></label>
        <label>出生日期<input type="date" required value={date} onChange={(event) => setDate(event.target.value)} /></label>
        {calendar === 'lunar' && <label className="natal-inline-check"><input type="checkbox" checked={leapMonth} onChange={(event) => setLeapMonth(event.target.checked)} />這是閏月</label>}
        <label>時間精確度<AppSelect value={accuracy} onChange={(event) => setAccuracy(event.target.value as BirthTimeAccuracy)}><option value="exact">精確</option><option value="approximate">約略</option><option value="unknown">時辰未知</option></AppSelect></label>
        <label>出生時間<input type="time" required={accuracy !== 'unknown'} disabled={accuracy === 'unknown'} value={time} onChange={(event) => setTime(event.target.value)} /></label>
        <label>出生城市<input type="text" value={city} onChange={(event) => setCity(event.target.value)} placeholder="例如：香港" /></label>
      </div>}

      {mode === 'manual' && <div className="natal-form-grid natal-form-grid--pillars">
        <label>年柱<input required maxLength={2} value={yearPillar} onChange={(event) => setYearPillar(event.target.value)} placeholder="丙午" /></label>
        <label>月柱<input required maxLength={2} value={monthPillar} onChange={(event) => setMonthPillar(event.target.value)} placeholder="己亥" /></label>
        <label>日柱<input required maxLength={2} value={dayPillar} onChange={(event) => setDayPillar(event.target.value)} placeholder="壬子" /></label>
        <label>時柱（可未知）<input maxLength={2} value={hourPillar} onChange={(event) => setHourPillar(event.target.value)} placeholder="留空代表未知" /></label>
        <p>系統會驗證六十甲子組合，日干由日柱第一字取得；不會猜測未知時柱。</p>
      </div>}

      {mode === 'day-master-only' && <div className="natal-form-grid">
        <label>本命日主<AppSelect value={dayMaster} onChange={(event) => setDayMaster(event.target.value)}>{HEAVENLY_STEMS.map((stem) => <option value={stem} key={stem}>{stem}</option>)}</AppSelect></label>
        <p>簡易模式只生成日主對今日天干的十神摘要，不聲稱擁有完整命盤。</p>
      </div>}

      {mode !== 'day-master-only' && <div className="natal-form-grid">
        <label>IANA 歷史時區<input required value={timeZone} onChange={(event) => setTimeZone(event.target.value)} placeholder="Asia/Hong_Kong" /></label>
        <label>子時換日<AppSelect value={dayBoundary} onChange={(event) => setDayBoundary(event.target.value as 'midnight' | 'late-zi')}><option value="midnight">民用午夜 00:00</option><option value="late-zi">晚子時 23:00</option></AppSelect></label>
      </div>}

      {mode !== 'day-master-only' && <p className="natal-convention-note">固定口徑：立春換年 · 節氣換月 · 民用時間。真太陽時尚未接入，預設為關閉。</p>}

      <div className="natal-form-actions">
        <AppButton type="submit" variant="primary">{profile ? '儲存並重新計算' : '建立本命資料'}</AppButton>
        {profile && <AppButton onClick={exportProfile}>匯出 JSON</AppButton>}
      </div>
      {message && <p className="natal-form-message" role="status">{message}</p>}
    </form>

    <section className="natal-import-placeholder" aria-label="命盤圖片匯入">
      <div><strong>命盤圖片匯入</strong><small>目前沒有可復用的 OCR 基礎設施，因此尚未接入。日後辨識結果仍必須由你逐柱確認。</small></div>
      <button type="button" disabled>尚未接入</button>
    </section>

    <section className="settings-module-list natal-notifications" aria-labelledby="natal-notification-title">
      <div className="settings-info-block"><strong id="natal-notification-title">每日簡報與提醒</strong><p>本階段只提供 App 內簡報與偏好保存。平台背景通知尚未接入，不會擅自申請通知權限。</p></div>
      <div className="settings-standard-row"><span className="settings-standard-copy"><span>每日流日簡報</span><small>開啟 App 時提供今日內容</small></span><AppSwitch label="每日流日簡報" checked={preferences.dailyBulletinEnabled} onChange={(value) => updatePreferences(profileId, { dailyBulletinEnabled: value })} /></div>
      <div className="settings-standard-row"><span className="settings-standard-copy"><span>偏好時間</span><small>保留給日後平台通知接入</small></span><input type="time" value={preferences.bulletinTime} onChange={(event) => updatePreferences(profileId, { bulletinTime: event.target.value })} /></div>
      <div className="settings-standard-row"><span className="settings-standard-copy"><span>節氣提醒</span></span><AppSwitch label="節氣提醒" checked={preferences.solarTermReminder} onChange={(value) => updatePreferences(profileId, { solarTermReminder: value })} /></div>
      <div className="settings-standard-row"><span className="settings-standard-copy"><span>流月提醒</span><small>僅保存偏好；流月引擎尚未實作</small></span><AppSwitch label="流月提醒" checked={preferences.lunarMonthReminder} onChange={(value) => updatePreferences(profileId, { lunarMonthReminder: value })} /></div>
      <div className="settings-standard-row"><span className="settings-standard-copy"><span>AI 延伸解讀</span><small>預設關閉；目前不傳送任何命盤欄位</small></span><AppSwitch label="AI 延伸解讀" checked={preferences.aiExtendedInterpretation} onChange={(value) => updatePreferences(profileId, { aiExtendedInterpretation: value })} /></div>
    </section>

    {profile && <section className="settings-info-block settings-info-block--danger natal-delete-zone">
      <strong>刪除本命資料</strong><p>只刪除此本機 Profile 的本命資料；不影響 Rune 其他個人檔案。</p>
      {!deleteArmed
        ? <AppButton variant="danger" onClick={() => setDeleteArmed(true)}>準備刪除</AppButton>
        : <div className="natal-form-actions"><AppButton onClick={() => setDeleteArmed(false)}>取消</AppButton><AppButton variant="danger" onClick={() => { deleteProfile(profileId); setDeleteArmed(false); setMessage('本命資料已刪除。'); }}>確認刪除</AppButton></div>}
    </section>}
  </div>;
}
