// Money per tournament / session and the bankroll built from them.
// Nothing here is stored: the bankroll is the starting balance + the net of every session + manual movements.
import { getLocale } from '../i18n/core'

export const CURRENCIES = ['€', '$', '£']
const ISO = { '€': 'EUR', '$': 'USD', '£': 'GBP' }

// Rooms don't say their currency in the hand histories we keep: default per room, editable in the bankroll settings
export const DEFAULT_PLATFORM_CURRENCY = { ggpoker: '$', pokerstars: '$', '888poker': '$', coinpoker: '$', ipoker: '€', winamax: '€' }

// Their summaries always list Hero's prize, so a summary without one means nothing was won.
// The PokerTracker 4 summaries (888, CoinPoker, iPoker, PokerStars) carry no prize at all.
const PRIZE_IN_SUMMARY = new Set(['ggpoker', 'winamax'])

// Approximate value of each currency in euros, only for the first exchange rates (the user can change them)
const EUR_VALUE = { '€': 1, '$': 0.86, '£': 1.16 }

export const defaultRate = (cur, main) => Math.round(((EUR_VALUE[cur] ?? 1) / (EUR_VALUE[main] ?? 1)) * 10000) / 10000

export const mainCurrency = settings => settings?.currency || '€'

export function rateOf(cur, settings) {
  const main = mainCurrency(settings)
  if (cur === main) return 1
  const r = Number(settings?.rates?.[cur])
  return r > 0 ? r : defaultRate(cur, main)
}

export const toMain = (amount, cur, settings) => amount * rateOf(cur, settings)

export function tournamentCurrency(tour, live, settings) {
  if (tour.platform === 'live') return live?.currency || '€'
  return settings?.platform_currency?.[tour.platform] || DEFAULT_PLATFORM_CURRENCY[tour.platform] || '$'
}

const round2 = n => Math.round(n * 100) / 100

// { status, currency, invested, prizes, net }
//   ok      → buy-in and prize known
//   pending → live tournament still running
//   unknown → no summary imported (no buy-in) or a summary without the prize
export function tournamentResult(tour, live, settings) {
  const currency = tournamentCurrency(tour, live, settings)
  if (tour.platform === 'live') {
    const finished = live ? live.status === 'finished' : tour.finish_position != null
    if (!finished) return { status: 'pending', currency }
  } else if (tour.buyin == null || (tour.prize_won == null && !PRIZE_IN_SUMMARY.has(tour.platform))) {
    return { status: 'unknown', currency }
  }
  const invested = round2(((Number(tour.buyin) || 0) + (Number(tour.buyin_rake) || 0)) * (tour.entries || 1))
  const prizes = round2((Number(tour.prize_won) || 0) + (Number(tour.bounty_won) || 0))
  return { status: 'ok', currency, invested, prizes, net: round2(prizes - invested) }
}

// Totals of a group of tournaments. Amounts are in the group's own currency when there is only one,
// otherwise converted to the main currency (`converted: true`).
export function summarize(tours, liveLinks, settings) {
  const main = mainCurrency(settings)
  const currencies = new Set()
  const sum = { count: 0, cashes: 0, unknown: 0, pending: 0 }
  const native = { invested: 0, prizes: 0 }
  const inMain = { invested: 0, prizes: 0 }
  for (const tour of tours) {
    const r = tournamentResult(tour, liveLinks?.get(tour.id), settings)
    if (r.status !== 'ok') { sum[r.status]++; continue }
    sum.count++
    if (r.prizes > 0) sum.cashes++
    currencies.add(r.currency)
    native.invested += r.invested
    native.prizes += r.prizes
    inMain.invested += toMain(r.invested, r.currency, settings)
    inMain.prizes += toMain(r.prizes, r.currency, settings)
  }
  const single = currencies.size === 1 ? [...currencies][0] : null
  const totals = single ? native : inMain
  const invested = round2(totals.invested)
  const prizes = round2(totals.prizes)
  return {
    ...sum,
    currency: single ?? main,
    converted: currencies.size > 1,
    invested,
    prizes,
    net: round2(prizes - invested),
    netMain: round2(inMain.prizes - inMain.invested),
    investedMain: round2(inMain.invested),
    roi: invested > 0 ? (prizes - invested) / invested : null,
  }
}

// "YYYY/MM/DD HH:MM:SS" (tournaments) or "YYYY-MM-DD" (movements, settings) → "YYYY-MM-DD"
const dayOf = d => (d ?? '').slice(0, 10).replace(/\//g, '-')

// { balance, monthNet, monthRoi, series: [{ day, balance }] } — null when the bankroll isn't set up
export function computeBankroll(tournaments, liveLinks, bankroll, today = new Date()) {
  const settings = bankroll?.settings
  if (!settings) return null
  const start = settings.start_date ? dayOf(settings.start_date) : ''
  const monthKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`

  const byDay = new Map() // day → change in the main currency
  const add = (day, amount) => byDay.set(day, (byDay.get(day) ?? 0) + amount)
  let monthNet = 0, monthInvested = 0

  for (const tour of tournaments) {
    const day = dayOf(tour.date)
    if (!day || day < start) continue
    const r = tournamentResult(tour, liveLinks?.get(tour.id), settings)
    if (r.status !== 'ok') continue
    const net = toMain(r.net, r.currency, settings)
    add(day, net)
    if (day.startsWith(monthKey)) {
      monthNet += net
      monthInvested += toMain(r.invested, r.currency, settings)
    }
  }
  for (const m of bankroll.movements ?? []) {
    const day = dayOf(m.date)
    if (!day || day < start) continue
    add(day, toMain(Number(m.amount) || 0, m.currency, settings))
  }

  let balance = Number(settings.initial_amount) || 0
  const series = [{ day: start || null, balance }]
  for (const day of [...byDay.keys()].sort()) {
    balance += byDay.get(day)
    series.push({ day, balance: round2(balance) })
  }
  return {
    balance: round2(balance),
    monthNet: round2(monthNet),
    monthRoi: monthInvested > 0 ? monthNet / monthInvested : null,
    series,
  }
}

export function formatMoney(n, cur, { sign = false } = {}) {
  const value = Number(n) || 0
  const text = Math.abs(value).toLocaleString(getLocale(), {
    style: 'currency',
    currency: ISO[cur] ?? 'EUR',
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  if (value < 0) return `−${text}`
  return sign && value > 0 ? `+${text}` : text
}

export function formatRoi(roi) {
  if (roi == null) return '—'
  const pct = Math.round(roi * 100)
  return `${pct > 0 ? '+' : pct < 0 ? '−' : ''}${Math.abs(pct)} %`
}

export const moneyColor = n => (n > 0 ? '#50d080' : n < 0 ? '#e07070' : '#8ab0cc')
