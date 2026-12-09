import { describe, expect, it } from 'vitest'
// @ts-expect-error plain JS module
import { headcount, tableList, tableText, stillDeciding, chipCounts, daysToGo, daysAgo, ago, KICK_OFF_MS } from './figures.js'

type G = { name: string; surname: string; attending: 'yes' | 'maybe' | 'no'; plusOne: boolean; plusOneName: string | null; team: string | null; updatedAt: number }
const g = (name: string, attending: G['attending'], updatedAt: number, plusOne = false, plusOneName: string | null = null): G => ({ name, surname: 'X', attending, plusOne, plusOneName, team: null, updatedAt })

const guests = [
  g('Thandi', 'yes', 30, true, 'Liam'),
  g('Mo', 'yes', 10, true),            // plus-one, name not given
  g('Ada', 'yes', 20),
  g('Rae', 'maybe', 5, true, 'Jo'),    // a Maybe's plus-one must not count towards Yes plus-ones
  g('Sipho', 'maybe', 1),
  g('Zed', 'no', 2, true, 'Pat'),      // neither must a No's
]

describe('headcount', () => {
  it('counts Yes, Maybe and No, and plus-ones from Yes replies only', () => {
    expect(headcount(guests)).toEqual({ yes: 3, maybe: 2, no: 1, plusOnes: 2, expected: 5, ifEveryMaybe: 5 + 2 + 1 })
  })
  it('adds up: Yes + plus-ones = expected', () => {
    const h = headcount(guests)
    expect(h.yes + h.plusOnes).toBe(h.expected)
  })
  it('is all zeros with no replies', () => {
    expect(headcount([])).toEqual({ yes: 0, maybe: 0, no: 0, plusOnes: 0, expected: 0, ifEveryMaybe: 0 })
  })
})

describe('tableList', () => {
  const items = tableList(guests)
  it('lists Yes guests oldest reply first with each plus-one on the next line, one seat per line', () => {
    expect(items.map((i: { n: number; kind: string; name: string | null }) => [i.n, i.kind, i.name])).toEqual([
      [1, 'guest', 'Mo X'], [2, 'plusOne', null], [3, 'guest', 'Ada X'], [4, 'guest', 'Thandi X'], [5, 'plusOne', 'Liam'],
    ])
    expect(items.length).toBe(headcount(guests).expected)
  })
  it('writes named and unnamed plus-ones into the plain-text list', () => {
    expect(tableText(items)).toBe('1. Mo X\n2. +1 of Mo (name not given)\n3. Ada X\n4. Thandi X\n5. Liam (+1 of Thandi)')
  })
  it('treats a blank plus-one name as not given', () => {
    expect(tableText(tableList([g('Mo', 'yes', 1, true, '  ')]))).toBe('1. Mo X\n2. +1 of Mo (name not given)')
  })
  it('is empty with no Yes replies', () => {
    expect(tableList([g('Rae', 'maybe', 1)])).toEqual([])
    expect(tableText([])).toBe('')
  })
})

describe('stillDeciding and chips', () => {
  it('lists only Maybe replies, oldest first', () => {
    expect(stillDeciding(guests).map((x: G) => x.name)).toEqual(['Sipho', 'Rae'])
  })
  it('counts each filter', () => {
    expect(chipCounts(guests)).toEqual({ all: 6, yes: 3, maybe: 2, no: 1 })
  })
})

describe('days', () => {
  it('counts to 21 Dec 2026 17:30 SAST', () => {
    expect(new Date(KICK_OFF_MS).toISOString()).toBe('2026-12-21T15:30:00.000Z')
    expect(daysToGo(Date.parse('2026-12-09T09:00:00Z'))).toBe(12)
    expect(daysToGo(KICK_OFF_MS - 86400000)).toBe(1)
    expect(daysToGo(KICK_OFF_MS - 1)).toBe(0)
    expect(daysToGo(KICK_OFF_MS - (12 * 86400000 + 7.5 * 3600000))).toBe(12)
    expect(daysToGo(KICK_OFF_MS + 1000)).toBe(0)
  })
  it('counts days since a reply', () => {
    const now = Date.parse('2026-12-09T10:00:00Z')
    expect(daysAgo(now - 6.5 * 86400000, now)).toBe(6)
    expect(ago(0)).toBe('today')
    expect(ago(1)).toBe('1 day ago')
    expect(ago(6)).toBe('6 days ago')
  })
})
