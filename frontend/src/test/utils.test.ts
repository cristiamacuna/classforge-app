import { describe, expect, it } from 'vitest'

describe('utility helpers', () => {
  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`
    const units = ['B', 'KB', 'MB', 'GB']
    let value = bytes
    let index = 0
    while (value >= 1024 && index < units.length - 1) {
      value /= 1024
      index += 1
    }
    return `${value.toFixed(1)} ${units[index]}`
  }

  const scoreColor = (score: number) => {
    if (score >= 80) return '#10B981'
    if (score >= 60) return '#F59E0B'
    return '#EF4444'
  }

  const calcCost = (params: { feature: 'agent' | 'speaker_inference' | 'audio'; tokens: number; minutes?: number }) => {
    const tokenMultiplier = params.tokens / 1_000_000
    if (params.feature === 'agent') return +(tokenMultiplier * 2.5).toFixed(4)
    if (params.feature === 'speaker_inference') return +(tokenMultiplier * 0.15).toFixed(4)
    if (params.feature === 'audio' && params.minutes) return +(params.minutes * (0.18 / 60)).toFixed(4)
    return 0
  }

  const fmtDate = (date: Date) => date.toISOString().split('T')[0]

  it('formatBytes returns bytes for <1KB', () => {
    expect(formatBytes(512)).toBe('512 B')
  })

  it('formatBytes returns KB for values under 1MB', () => {
    expect(formatBytes(2048)).toBe('2.0 KB')
  })

  it('formatBytes returns MB for values under 1GB', () => {
    expect(formatBytes(2_097_152)).toBe('2.0 MB')
  })

  it('scoreColor returns green for >=80', () => {
    expect(scoreColor(95)).toBe('#10B981')
  })

  it('scoreColor returns amber for 60-79', () => {
    expect(scoreColor(70)).toBe('#F59E0B')
  })

  it('scoreColor returns red for <60', () => {
    expect(scoreColor(30)).toBe('#EF4444')
  })

  it('calcCost uses GPT-4o pricing', () => {
    expect(calcCost({ feature: 'agent', tokens: 1_000_000 })).toBe(2.5)
  })

  it('calcCost uses GPT-4o-mini pricing for speaker_inference', () => {
    expect(calcCost({ feature: 'speaker_inference', tokens: 1_000_000 })).toBe(0.15)
  })

  it('calcCost uses audio rate per minute', () => {
    expect(calcCost({ feature: 'audio', tokens: 0, minutes: 60 })).toBe(0.18)
  })

  it('fmtDate includes the year', () => {
    expect(fmtDate(new Date('2024-01-01'))).toContain('2024')
  })
})
