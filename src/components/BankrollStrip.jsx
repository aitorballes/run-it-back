import { useMemo, useState } from 'react'
import { useI18n, fmtNumber, getLocale } from '../i18n/core'
import { saveBankrollSettings, addBankrollMovement, deleteBankrollMovement } from '../lib/db'
import {
  CURRENCIES, DEFAULT_PLATFORM_CURRENCY, computeBankroll, mainCurrency, rateOf, defaultRate,
  formatMoney, formatRoi, moneyColor,
} from '../lib/bankroll'
import { typeMoney, parseMoney } from '../lib/liveTournament'
import { MASK } from '../lib/hideMoney'

const PLATFORM_NAMES = { ggpoker: 'GGPoker', winamax: 'Winamax', '888poker': '888poker', coinpoker: 'CoinPoker', ipoker: 'iPoker', pokerstars: 'PokerStars' }

const todayISO = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Bankroll strip on top of the Dashboard list: balance, this month and a small evolution chart
export default function BankrollStrip({ userId, tournaments, liveLinks, bankroll, onChange, isMobile, hidden }) {
  const { t } = useI18n()
  const [modal, setModal] = useState(null) // 'movement' | 'settings'
  const settings = bankroll.settings
  const main = mainCurrency(settings)
  const data = useMemo(() => computeBankroll(tournaments, liveLinks, bankroll), [tournaments, liveLinks, bankroll])

  return (
    <>
      <div style={{ ...s.strip, padding: isMobile ? '14px 14px' : '16px 20px' }}>
        {!data ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', width: '100%' }}>
            <div style={{ flex: 1, minWidth: 200 }}>
              <div style={s.label}>{t('bankroll.title')}</div>
              <div style={s.hint}>{t('bankroll.setupHint')}</div>
            </div>
            <button style={s.primaryBtn} onClick={() => setModal('settings')}>{t('bankroll.setup')}</button>
          </div>
        ) : (
          <>
            <div style={s.block}>
              <div style={s.label}>{t('bankroll.title')}</div>
              <div style={{ ...s.balance, fontSize: isMobile ? 22 : 26 }}>{hidden ? MASK : formatMoney(data.balance, main)}</div>
            </div>
            <div style={s.block}>
              <div style={s.label}>{t('bankroll.thisMonth')}</div>
              <div style={{ ...s.value, color: hidden ? '#4a7090' : moneyColor(data.monthNet) }}>{hidden ? MASK : formatMoney(data.monthNet, main, { sign: true })}</div>
            </div>
            <div style={s.block}>
              <div style={s.label}>{t('bankroll.monthRoi')}</div>
              <div style={{ ...s.value, color: hidden ? '#4a7090' : moneyColor(data.monthRoi ?? 0) }}>{hidden ? MASK : formatRoi(data.monthRoi)}</div>
            </div>
            {!isMobile && !hidden && <Sparkline series={data.series} />}
            <div style={{ display: 'flex', gap: 8, marginLeft: isMobile ? 0 : 'auto', width: isMobile ? '100%' : 'auto' }}>
              <button style={{ ...s.btn, flex: isMobile ? 1 : 'none' }} onClick={() => setModal('movement')}>{t('bankroll.movement')}</button>
              <button style={s.iconBtn} onClick={() => setModal('settings')} title={t('bankroll.settings')} aria-label={t('bankroll.settings')}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
              </button>
            </div>
          </>
        )}
      </div>

      {modal === 'settings' && (
        <SettingsModal
          userId={userId}
          settings={settings}
          platforms={[...new Set(tournaments.map(x => x.platform).filter(p => p && p !== 'live'))]}
          onClose={() => setModal(null)}
          onSaved={saved => { onChange({ ...bankroll, settings: saved }); setModal(null) }}
        />
      )}
      {modal === 'movement' && (
        <MovementModal
          userId={userId}
          bankroll={bankroll}
          hidden={hidden}
          onClose={() => setModal(null)}
          onChange={onChange}
        />
      )}
    </>
  )
}

function Sparkline({ series }) {
  const pts = series.slice(-40)
  if (pts.length < 2) return null
  const W = 140, H = 36
  const vals = pts.map(p => p.balance)
  const min = Math.min(...vals), max = Math.max(...vals)
  const span = max - min || 1
  const points = pts.map((p, i) => `${Math.round((i / (pts.length - 1)) * W)},${Math.round(H - 3 - ((p.balance - min) / span) * (H - 6))}`).join(' ')
  const up = vals.at(-1) >= vals[0]
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ flexShrink: 0 }} aria-hidden="true">
      <polyline fill="none" stroke={up ? '#40c070' : '#e07070'} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" points={points} />
    </svg>
  )
}

function Modal({ title, onClose, children, footer }) {
  return (
    <div style={s.backdrop} onClick={e => e.target === e.currentTarget && onClose()}>
      <div style={s.modal}>
        <div style={s.modalHeader}>
          <span style={s.modalTitle}>{title}</span>
          <button style={s.modalClose} onClick={onClose}>✕</button>
        </div>
        <div style={s.modalBody}>{children}</div>
        {footer && <div style={s.modalFooter}>{footer}</div>}
      </div>
    </div>
  )
}

const Field = ({ label, children }) => (
  <div style={s.field}>
    <label style={s.fieldLabel}>{label}</label>
    {children}
  </div>
)

const parseRate = str => {
  const n = parseFloat(String(str).replace(',', '.'))
  return n > 0 ? n : null
}

function SettingsModal({ userId, settings, platforms, onClose, onSaved }) {
  const { t } = useI18n()
  const [currency, setCurrency] = useState(mainCurrency(settings))
  const [initial, setInitial] = useState(() => (settings ? typeMoney(fmtNumber(settings.initial_amount, { maximumFractionDigits: 2 })) : ''))
  const [startDate, setStartDate] = useState(settings?.start_date ?? todayISO())
  const [rates, setRates] = useState(() => Object.fromEntries(Object.entries(settings?.rates ?? {}).map(([k, v]) => [k, String(v)])))
  const [platformCurrency, setPlatformCurrency] = useState(settings?.platform_currency ?? {})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  // Rates are kept per main currency: switching it suggests fresh ones
  function changeCurrency(cur) {
    setCurrency(cur)
    setRates({})
  }

  async function save() {
    setSaving(true)
    setError(null)
    try {
      const cleanRates = {}
      for (const cur of CURRENCIES) {
        if (cur === currency) continue
        cleanRates[cur] = parseRate(rates[cur]) ?? defaultRate(cur, currency)
      }
      const saved = await saveBankrollSettings(userId, {
        currency,
        initial_amount: parseMoney(initial) ?? 0,
        start_date: startDate || null,
        rates: cleanRates,
        platform_currency: platformCurrency,
      })
      onSaved(saved)
    } catch (e) {
      console.error(e)
      setError(t('bankroll.saveError'))
      setSaving(false)
    }
  }

  return (
    <Modal
      title={t('bankroll.settings')}
      onClose={onClose}
      footer={<>
        <button style={s.clearBtn} onClick={onClose} disabled={saving}>{t('common.cancel')}</button>
        <button style={{ ...s.applyBtn, opacity: saving ? 0.6 : 1 }} onClick={save} disabled={saving}>
          {saving ? t('common.saving') : t('common.save')}
        </button>
      </>}
    >
      <div style={{ display: 'flex', gap: 10 }}>
        <Field label={t('bankroll.initial')}>
          <input style={s.input} inputMode="decimal" value={initial} placeholder="1.000" onChange={e => setInitial(typeMoney(e.target.value))} />
        </Field>
        <Field label={t('bankroll.currency')}>
          <select style={{ ...s.input, width: 80 }} value={currency} onChange={e => changeCurrency(e.target.value)}>
            {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </Field>
      </div>
      <Field label={t('bankroll.startDate')}>
        <input style={s.input} type="date" value={startDate} onChange={e => setStartDate(e.target.value)} />
        <div style={s.fieldHint}>{t('bankroll.startDateHint')}</div>
      </Field>
      <Field label={t('bankroll.rates')}>
        {CURRENCIES.filter(c => c !== currency).map(cur => (
          <div key={cur} style={s.inlineRow}>
            <span style={s.inlineLabel}>1 {cur} =</span>
            <input style={{ ...s.input, flex: 1 }} inputMode="decimal" value={rates[cur] ?? ''}
              placeholder={String(defaultRate(cur, currency))}
              onChange={e => setRates(r => ({ ...r, [cur]: e.target.value.replace(/[^\d.,]/g, '') }))} />
            <span style={s.inlineLabel}>{currency}</span>
          </div>
        ))}
        <div style={s.fieldHint}>{t('bankroll.ratesHint')}</div>
      </Field>
      {platforms.length > 0 && (
        <Field label={t('bankroll.roomCurrency')}>
          {platforms.map(p => (
            <div key={p} style={s.inlineRow}>
              <span style={{ ...s.inlineLabel, flex: 1 }}>{PLATFORM_NAMES[p] ?? p}</span>
              <select style={{ ...s.input, width: 80 }}
                value={platformCurrency[p] ?? DEFAULT_PLATFORM_CURRENCY[p] ?? '$'}
                onChange={e => setPlatformCurrency(pc => ({ ...pc, [p]: e.target.value }))}>
                {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          ))}
        </Field>
      )}
      {error && <div style={s.error}>{error}</div>}
    </Modal>
  )
}

const KINDS = ['deposit', 'withdrawal', 'adjustment']

function MovementModal({ userId, bankroll, hidden, onClose, onChange }) {
  const { t } = useI18n()
  const settings = bankroll.settings
  const main = mainCurrency(settings)
  const [kind, setKind] = useState('deposit')
  const [negative, setNegative] = useState(false)
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState(main)
  const [date, setDate] = useState(todayISO())
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function add() {
    const value = parseMoney(amount)
    if (!value) { setError(t('bankroll.amountRequired')); return }
    const signed = kind === 'withdrawal' || (kind === 'adjustment' && negative) ? -value : value
    setSaving(true)
    setError(null)
    try {
      const row = await addBankrollMovement(userId, { kind, amount: signed, currency, date, note: note.trim() || null })
      const movements = [row, ...bankroll.movements].sort((a, b) => b.date.localeCompare(a.date))
      onChange({ ...bankroll, movements })
      setAmount('')
      setNote('')
    } catch (e) {
      console.error(e)
      setError(t('bankroll.saveError'))
    } finally {
      setSaving(false)
    }
  }

  async function remove(m) {
    if (!window.confirm(t('bankroll.deleteConfirm'))) return
    try {
      await deleteBankrollMovement(m.id)
      onChange({ ...bankroll, movements: bankroll.movements.filter(x => x.id !== m.id) })
    } catch (e) {
      console.error(e)
      setError(t('bankroll.saveError'))
    }
  }

  return (
    <Modal title={t('bankroll.movements')} onClose={onClose}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {KINDS.map(k => (
          <button key={k} style={{ ...s.chip, ...(kind === k ? s.chipActive : {}) }} onClick={() => setKind(k)}>
            {t(`bankroll.kind.${k}`)}
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 10 }}>
        {kind === 'adjustment' && (
          <button style={{ ...s.input, width: 44, cursor: 'pointer', fontWeight: 900, color: negative ? '#e07070' : '#50d080' }}
            onClick={() => setNegative(v => !v)} aria-label={t('bankroll.toggleSign')}>
            {negative ? '−' : '+'}
          </button>
        )}
        <input style={{ ...s.input, flex: 1, fontSize: 16 }} inputMode="decimal" placeholder="100" value={amount}
          onChange={e => { setAmount(typeMoney(e.target.value)); setError(null) }} />
        <select style={{ ...s.input, width: 70 }} value={currency} onChange={e => setCurrency(e.target.value)}>
          {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      <div style={{ display: 'flex', gap: 10 }}>
        <input style={{ ...s.input, width: 150 }} type="date" value={date} onChange={e => setDate(e.target.value)} />
        <input style={{ ...s.input, flex: 1, minWidth: 0 }} value={note} maxLength={80}
          placeholder={t('bankroll.notePlaceholder')} onChange={e => setNote(e.target.value)} />
      </div>
      {error && <div style={s.error}>{error}</div>}
      <button style={{ ...s.applyBtn, opacity: saving ? 0.6 : 1 }} onClick={add} disabled={saving}>
        {saving ? t('common.saving') : t('bankroll.add')}
      </button>

      {bankroll.movements.length > 0 && (
        <div style={s.list}>
          {bankroll.movements.map(m => (
            <div key={m.id} style={s.listRow}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={s.listKind}>{t(`bankroll.kind.${m.kind}`)}{m.note ? <span style={s.listNote}> · {m.note}</span> : null}</div>
                <div style={s.listDate}>{new Date(`${m.date}T00:00:00`).toLocaleDateString(getLocale())}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ ...s.listAmount, color: hidden ? '#4a7090' : moneyColor(Number(m.amount)) }}>{hidden ? MASK : formatMoney(m.amount, m.currency, { sign: true })}</div>
                {m.currency !== main && !hidden && (
                  <div style={s.listDate}>≈ {formatMoney(Number(m.amount) * rateOf(m.currency, settings), main, { sign: true })}</div>
                )}
              </div>
              <button style={s.deleteBtn} onClick={() => remove(m)} aria-label={t('common.delete')}>✕</button>
            </div>
          ))}
        </div>
      )}
    </Modal>
  )
}

const s = {
  strip: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '12px 28px',
    background: 'linear-gradient(160deg, #0e1828 0%, #090f1a 100%)',
    border: '1px solid #1a2a3a',
    borderRadius: 14,
    boxShadow: '0 4px 20px rgba(0,0,0,0.5)',
  },
  block: { display: 'flex', flexDirection: 'column', gap: 4 },
  label: { fontSize: 9, fontWeight: 800, color: '#2a5070', letterSpacing: '1px', textTransform: 'uppercase' },
  balance: { fontWeight: 900, color: '#d0e4f8', lineHeight: 1, letterSpacing: '0.2px' },
  value: { fontSize: 16, fontWeight: 900, lineHeight: 1.2 },
  hint: { fontSize: 12, color: '#4a7090', marginTop: 4, fontWeight: 600 },
  btn: {
    background: 'none', border: '1px solid #2a3a52', borderRadius: 8,
    padding: '8px 14px', color: '#7ab0d8', fontSize: 12, fontWeight: 800, cursor: 'pointer',
  },
  iconBtn: {
    background: 'none', border: '1px solid #2a3a52', borderRadius: 8,
    padding: '0 10px', color: '#4a7090', cursor: 'pointer', display: 'flex', alignItems: 'center',
  },
  primaryBtn: {
    background: 'linear-gradient(135deg, #1e5cad, #0c3080)', border: '1px solid #2a4a80', borderRadius: 9,
    padding: '9px 16px', color: '#d0e8ff', fontSize: 13, fontWeight: 800, cursor: 'pointer',
  },
  backdrop: {
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100,
  },
  modal: {
    background: 'linear-gradient(160deg, #131c2c 0%, #0c1420 100%)',
    border: '1px solid #2a3a52',
    borderRadius: 18,
    width: 'min(440px, calc(100vw - 32px))',
    maxHeight: 'calc(100dvh - 32px)',
    display: 'flex',
    flexDirection: 'column',
    boxShadow: '0 30px 90px rgba(0,0,0,0.8), inset 0 1px 0 rgba(255,255,255,0.04)',
    overflow: 'hidden',
  },
  modalHeader: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '18px 22px 14px', borderBottom: '1px solid #1a2a3a',
  },
  modalTitle: { fontSize: 14, fontWeight: 800, color: '#c0d8f0', letterSpacing: '0.3px' },
  modalClose: { background: 'none', border: 'none', color: '#3a5a70', cursor: 'pointer', fontSize: 14, padding: '2px 6px' },
  modalBody: { padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 16, overflowY: 'auto' },
  modalFooter: { display: 'flex', gap: 10, padding: '14px 22px 20px', borderTop: '1px solid #1a2a3a' },
  field: { display: 'flex', flexDirection: 'column', gap: 7, flex: 1, minWidth: 0 },
  fieldLabel: { fontSize: 10, fontWeight: 800, color: '#3a6080', letterSpacing: '1px', textTransform: 'uppercase' },
  fieldHint: { fontSize: 11, color: '#3a5a70', lineHeight: 1.4 },
  input: {
    background: '#080e18', border: '1px solid #1e2e42', borderRadius: 9, padding: '10px 13px',
    color: '#c8d4e8', fontSize: 16, outline: 'none', colorScheme: 'dark', boxSizing: 'border-box',
  },
  inlineRow: { display: 'flex', alignItems: 'center', gap: 10 },
  inlineLabel: { fontSize: 13, color: '#7ab0d8', fontWeight: 700, whiteSpace: 'nowrap' },
  clearBtn: {
    flex: 1, background: 'none', border: '1px solid #2a3a52', borderRadius: 9, padding: '10px',
    color: '#4a7090', fontSize: 13, fontWeight: 700, cursor: 'pointer',
  },
  applyBtn: {
    flex: 2, background: 'linear-gradient(135deg, #1e5cad, #0c3080)', border: '1px solid #2a4a80', borderRadius: 9,
    padding: '10px', color: '#d0e8ff', fontSize: 13, fontWeight: 800, cursor: 'pointer',
    boxShadow: '0 4px 20px rgba(20,60,160,0.35)',
  },
  chip: {
    background: 'none', border: '1px solid #2a3a52', borderRadius: 7,
    padding: '8px 13px', color: '#4a7090', fontSize: 12, fontWeight: 700, cursor: 'pointer',
  },
  chipActive: { background: 'rgba(60,180,120,0.12)', border: '1px solid #3a8a5a', color: '#50d080' },
  error: {
    fontSize: 12, color: '#e07070', background: 'rgba(160,30,30,0.1)',
    border: '1px solid rgba(160,30,30,0.2)', borderRadius: 8, padding: '10px 14px',
  },
  list: { display: 'flex', flexDirection: 'column', borderTop: '1px solid #1a2a3a', paddingTop: 6 },
  listRow: { display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: '1px solid #111c2a' },
  listKind: { fontSize: 13, color: '#a0c0e0', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  listNote: { color: '#4a7090', fontWeight: 600 },
  listDate: { fontSize: 11, color: '#3a5a70', fontWeight: 600, marginTop: 2 },
  listAmount: { fontSize: 13, fontWeight: 900 },
  deleteBtn: { background: 'none', border: 'none', color: '#3a5a70', cursor: 'pointer', fontSize: 13, padding: '6px 4px' },
}
