import { useState, useEffect, useRef, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '@clerk/react'
import { api, BASE_URL } from '../lib/api'
import { useAgent } from '../contexts/AgentContext'
import type { Exam, ExamEvent, SpeakerScore, Transcript, WordScore, Syllable } from '../lib/api'

// ── Helpers ──────────────────────────────────────────────────────────────────

const STATUS_LABEL: Record<string, string> = {
  uploading:      'Uploading',
  pending_review: 'Needs Review',
  pending:        'Pending',
  processing:     'Processing',
  completed:      'Completed',
  failed:         'Failed',
}

const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  uploading:      { bg: '#F0FDF4', text: '#166534' },
  pending_review: { bg: '#FEF3C7', text: '#92400E' },
  pending:        { bg: '#EDE9FE', text: '#5B21B6' },
  processing:     { bg: '#DBEAFE', text: '#1E40AF' },
  completed:      { bg: '#D1FAE5', text: '#065F46' },
  failed:         { bg: '#FEE2E2', text: '#991B1B' },
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

const SPEAKER_PALETTE = [
  { avatarBg: '#0C2F2F', avatarText: '#6EE7B7' },
  { avatarBg: '#1E3A5F', avatarText: '#93C5FD' },
  { avatarBg: '#431407', avatarText: '#FDBA74' },
  { avatarBg: '#2E1065', avatarText: '#C4B5FD' },
]

function scoreColor(v: number) {
  return v >= 80 ? '#10B981' : v >= 60 ? '#F59E0B' : '#EF4444'
}

function pronunciationIssueDisplay(word: WordScore) {
  if (word.low_confidence && word.raw_word?.trim()) return word.raw_word.trim()
  return word.word
}

function pronunciationIssueNote(word: WordScore) {
  if (!word.low_confidence || !word.raw_word?.trim()) return ''
  return 'Low-confidence guess from the audio'
}

function categoryTip(category: string, val: number) {
  if (category === 'Fluency') {
    if (val >= 80) return 'Speaks smoothly with natural pace. Encourage more complex conversation topics.'
    if (val >= 60) return 'Some hesitations noted. Practice daily read-aloud exercises and conversation shadowing.'
    return 'Frequent pauses disrupt communication. Recommend daily speaking practice and listening to native speakers.'
  }
  if (category === 'Prosody') {
    if (val >= 80) return 'Natural intonation and stress patterns. Focus on expressive reading and nuanced delivery.'
    if (val >= 60) return 'Occasional flat delivery or misplaced stress. Practice sentence stress drills and intonation patterns.'
    return 'Monotone or incorrect stress patterns. Focus on listening and mimicking native speaker intonation daily.'
  }
  if (category === 'Completeness') {
    if (val >= 80) return 'Responses are complete and well-developed.'
    if (val >= 60) return 'Some answers trail off. Encourage elaborating with examples and fuller explanations.'
    return 'Many incomplete responses. Practice answering in full sentences and expanding ideas with at least 3 sentences per answer.'
  }
  if (category === 'Vocabulary') {
    if (val >= 80) return 'Rich vocabulary range shown. Challenge with advanced topic-specific terminology.'
    if (val >= 60) return 'Adequate range but limited variety. Encourage reading and building topic-specific vocabulary lists.'
    return 'Limited vocabulary hinders expression. Recommend daily vocabulary study with contextual usage practice.'
  }
  if (category === 'Topic Knowledge') {
    if (val >= 80) return 'Strong topic knowledge demonstrated throughout.'
    if (val >= 60) return 'Basic understanding shown but lacks depth. Review key concepts and encourage deeper reading on the topic.'
    return 'Insufficient topic knowledge. Student needs focused study of the exam topic before the next assessment.'
  }
  return ''
}

function joinLabels(labels: string[]) {
  if (labels.length === 0) return ''
  if (labels.length === 1) return labels[0]
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`
  return `${labels.slice(0, -1).join(', ')}, and ${labels[labels.length - 1]}`
}

function buildPasteReadySummary({
  name,
  feedback,
  strengths,
  focusAreas,
  pronIssueSummaries,
  grammarErrors,
  reviewSegments,
}: {
  name: string
  feedback?: string
  strengths: Array<{ label: string; value: number }>
  focusAreas: Array<{ label: string; value: number }>
  pronIssueSummaries: PronunciationIssueSummary[]
  grammarErrors: SpeakerScore['grammar_errors']
  reviewSegments: Array<{ t: Transcript; segmentIndex: number }>
}) {
  const lines: string[] = [`${name}`]

  if (feedback && feedback.trim()) {
    lines.push(`Summary: ${feedback.trim()}`)
  }

  if (strengths.length > 0) {
    lines.push(`Stronger areas: ${joinLabels(strengths.map(area => `${area.label} (${area.value})`))}.`)
  }

  if (focusAreas.length > 0) {
    lines.push(`Needs support: ${joinLabels(focusAreas.map(area => `${area.label} (${area.value})`))}.`)
  }

  const topPronunciation = pronIssueSummaries[0]
  if (topPronunciation) {
    lines.push(
      `Pronunciation pattern: "${topPronunciation.display}" marked as ${topPronunciation.errorType} ${topPronunciation.count} time${topPronunciation.count === 1 ? '' : 's'} (lowest ${Math.round(topPronunciation.minAccuracy)}%).`,
    )
  }

  const topGrammar = grammarErrors?.[0]
  if (topGrammar) {
    const correction = topGrammar.correction ? ` Suggested correction: "${topGrammar.correction}".` : ''
    lines.push(`Grammar signal: ${topGrammar.error} in "${topGrammar.phrase}".${correction}`)
  }

  const reviewMoment = reviewSegments[0]
  if (reviewMoment) {
    const observed = reviewMoment.t.spoken_text?.trim() || reviewMoment.t.text?.trim() || '[unclear]'
    const likely = reviewMoment.t.likely_intended_text?.trim()
    const likelyText = likely ? ` Likely meant: "${likely}".` : ''
    lines.push(`Review audio: ${observed} at ${(reviewMoment.t.offset_ms / 1000).toFixed(1)}s.${likelyText}`)
  }

  const nextStep = focusAreas[0] ? categoryTip(focusAreas[0].label, focusAreas[0].value) : ''
  if (nextStep) {
    lines.push(`Next teaching step: ${nextStep}`)
  }

  return lines.join('\n')
}

type PronunciationIssueSummary = {
  key: string
  display: string
  note: string
  errorType: string
  count: number
  minAccuracy: number
}

function summarizePronunciationIssues(words: WordScore[]): PronunciationIssueSummary[] {
  const grouped = new Map<string, PronunciationIssueSummary>()

  for (const word of words) {
    const errorType = word.error_type ?? ''
    if (!errorType || errorType === 'None') continue

    const display = pronunciationIssueDisplay(word)
    const note = pronunciationIssueNote(word)
    const key = `${display}__${errorType}__${note}`
    const existing = grouped.get(key)
    if (existing) {
      existing.count += 1
      existing.minAccuracy = Math.min(existing.minAccuracy, word.accuracy_score)
      continue
    }
    grouped.set(key, {
      key,
      display,
      note,
      errorType,
      count: 1,
      minAccuracy: word.accuracy_score,
    })
  }

  return Array.from(grouped.values()).sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count
    return a.minAccuracy - b.minAccuracy
  })
}

function PronunciationModal({ word, onClose }: { word: WordScore; onClose: () => void }) {
  const darkRed = word.accuracy_score < 80
  const color = darkRed ? '#B91C1C' : '#EA580C'
  const errorLabel = word.error_type && word.error_type !== 'None' ? word.error_type : 'Mispronunciation'

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: 'rgba(0,0,0,0.45)' }}
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl p-6 w-full mx-4"
        style={{ maxWidth: 360 }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between mb-5">
          <div>
            <h3 className="text-2xl font-bold tracking-tight" style={{ color }}>{word.word}</h3>
            <p className="text-sm text-gray-400 mt-0.5">
              {errorLabel} &middot; {Math.round(word.accuracy_score)}% accuracy
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-gray-300 hover:text-gray-500 transition-colors text-2xl leading-none mt-0.5"
          >
            ×
          </button>
        </div>

        {/* Syllable bars */}
        {word.syllables && word.syllables.length > 0 ? (
          <div className="space-y-3">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest mb-3">
              Syllable Breakdown
            </p>
            {word.syllables.map((s: Syllable, i: number) => {
              const pct = Math.round(s.accuracy_score)
              const barColor = pct < 80 ? '#B91C1C' : pct < 90 ? '#EA580C' : '#22C55E'
              return (
                <div key={i} className="flex items-center gap-3">
                  <span className="text-sm font-mono text-gray-700 w-14 shrink-0">{s.syllable}</span>
                  <div className="flex-1 bg-gray-100 rounded-full h-2 overflow-hidden">
                    <div
                      className="h-2 rounded-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: barColor }}
                    />
                  </div>
                  <span className="text-sm font-semibold w-10 text-right tabular-nums" style={{ color: barColor }}>
                    {pct}%
                  </span>
                </div>
              )
            })}
          </div>
        ) : (
          <p className="text-sm text-gray-400 text-center py-2">No syllable data available</p>
        )}
      </div>
    </div>,
    document.body
  )
}

type TooltipPos = { top: number; align: 'left' | 'center' | 'right'; x: number }

function HighlightedWord({ word }: { word: WordScore }) {
  const [modalOpen, setModalOpen] = useState(false)
  const [tooltipPos, setTooltipPos] = useState<TooltipPos | null>(null)
  const spanRef = useRef<HTMLSpanElement>(null)

  const errorType = word.error_type ?? 'None'
  const isOmission  = errorType === 'Omission'
  const isInsertion = errorType === 'Insertion'
  const isLowConfidence = word.low_confidence === true
  const hasSyllables = word.syllables && word.syllables.length > 0
  const tooltipEligible = hasSyllables || isOmission || isInsertion || isLowConfidence
  const darkRed = !isOmission && !isInsertion && !isLowConfidence && word.accuracy_score < 80
  const lightRed = !isOmission && !isInsertion && !isLowConfidence && word.accuracy_score >= 80 && word.accuracy_score < 90
  const isHighlighted = isOmission || isInsertion || darkRed || lightRed || isLowConfidence

  if (!isHighlighted) {
    return <span>{word.word}{' '}</span>
  }

  const color = isOmission ? '#9CA3AF' : isInsertion ? '#7C3AED' : isLowConfidence ? '#B45309' : darkRed ? '#B91C1C' : '#EA580C'
  const handleMouseEnter = () => {
    if (!tooltipEligible || !spanRef.current) return
    const rect = spanRef.current.getBoundingClientRect()
    const vw = window.innerWidth
    const top = rect.top - 34
    if (rect.right > vw * 0.65) {
      setTooltipPos({ top, align: 'right', x: vw - rect.right })
    } else if (rect.left < vw * 0.35) {
      setTooltipPos({ top, align: 'left', x: rect.left })
    } else {
      setTooltipPos({ top, align: 'center', x: rect.left + rect.width / 2 })
    }
  }

  const tooltipText = isOmission
    ? 'Omission — student skipped this word'
    : isInsertion
    ? 'Insertion — extra word not in reference'
    : isLowConfidence
    ? `Unclear word${word.raw_word ? ` — model guess: ${word.raw_word}` : ''}${word.low_confidence_reason ? ` (${word.low_confidence_reason})` : ''}`
    : hasSyllables
    ? word.syllables!.map((s: Syllable) => `${s.syllable}: ${Math.round(s.accuracy_score)}%`).join('  ·  ')
    : ''

  const tooltipFixedStyle = (): React.CSSProperties => {
    if (!tooltipPos) return {}
    const base: React.CSSProperties = { position: 'fixed', top: tooltipPos.top }
    if (tooltipPos.align === 'right')  return { ...base, right: tooltipPos.x }
    if (tooltipPos.align === 'left')   return { ...base, left: tooltipPos.x }
    return { ...base, left: tooltipPos.x, transform: 'translateX(-50%)' }
  }

  return (
    <>
      <span
        ref={spanRef}
        style={{ display: 'inline-block' }}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={() => setTooltipPos(null)}
        onClick={() => setModalOpen(true)}
      >
        <span
          className={darkRed ? 'font-semibold' : undefined}
          style={{
            color,
            cursor: 'pointer',
            textDecoration: isOmission ? 'line-through underline' : 'underline',
            textDecorationStyle: isOmission ? 'dashed' : 'dotted',
            textUnderlineOffset: '3px',
            opacity: isOmission ? 0.7 : 1,
          }}
        >
          {word.word}
        </span>
      </span>
      {' '}
      {tooltipPos && tooltipEligible && createPortal(
        <span style={{
          ...tooltipFixedStyle(),
          backgroundColor: '#1F2937',
          color: '#F9FAFB',
          fontSize: '0.7rem',
          fontFamily: 'monospace',
          whiteSpace: 'nowrap',
          padding: '4px 8px',
          borderRadius: 6,
          pointerEvents: 'none',
          zIndex: 9999,
          boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
        }}>
          {tooltipText}
        </span>,
        document.body
      )}
      {modalOpen && <PronunciationModal word={word} onClose={() => setModalOpen(false)} />}
    </>
  )
}

function TranscriptBubble({
  t,
  segmentIndex,
  speakerName,
  speakerIndex,
  score,
  isDark,
  onPlaySegment,
  isPlaying,
  isLoading,
}: {
  t: Transcript
  segmentIndex: number
  speakerName: string
  speakerIndex: number
  score?: SpeakerScore
  isDark: boolean
  onPlaySegment: (index: number) => void
  isPlaying: boolean
  isLoading: boolean
}) {
  const isRight = speakerIndex % 2 === 1
  const palette = SPEAKER_PALETTE[speakerIndex % SPEAKER_PALETTE.length]
  const displayText = t.text?.trim() || '[unclear]'
  const likelyIntended = t.likely_intended_text?.trim() || ''
  const segmentLowConfidenceHint = t.low_confidence
    ? `Low-confidence segment${t.low_confidence_reason ? ` (${t.low_confidence_reason})` : ''}`
    : ''
  const matchText = displayText.toLowerCase()
  const grammarErrors = score?.grammar_errors?.filter(e => matchText.includes(e.phrase.toLowerCase())) ?? []
  const bubbleBg  = isRight
    ? (isDark ? '#1E2A3A' : '#EBF3FF')
    : (isDark ? '#252538' : '#F0F0F0')
  const textColor = isDark ? '#E8E6F0' : '#1A1714'
  const mutedColor = isDark ? '#9B99B0' : '#6B7280'
  const borderRadius = isRight
    ? '1rem 0.25rem 1rem 1rem'
    : '0.25rem 1rem 1rem 1rem'

  function togglePlay() {
    onPlaySegment(segmentIndex)
  }

  const dur = t.duration_ms > 0 ? `${(t.duration_ms / 1000).toFixed(1)}s` : ''

  return (
    <div className={`flex items-end gap-1.5 sm:gap-2 ${isRight ? 'flex-row-reverse' : 'flex-row'}`}>
      {/* Avatar */}
      <div
        className="w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 mb-5"
        style={{ backgroundColor: palette.avatarBg, color: palette.avatarText }}
      >
        {speakerName.charAt(0).toUpperCase()}
      </div>

      {/* Bubble + meta */}
      <div className={`flex flex-col gap-1 max-w-[85%] sm:max-w-[75%] ${isRight ? 'items-end' : 'items-start'}`}>
        <span className="text-xs font-semibold px-1" style={{ color: palette.avatarText }}>
          {speakerName}
        </span>
        <div className="px-3.5 py-2.5" style={{ backgroundColor: bubbleBg, borderRadius }}>
          {t.low_confidence && (
            <div className="mb-2">
              <span
                title={segmentLowConfidenceHint || undefined}
                className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase"
                style={{
                  backgroundColor: isDark ? 'rgba(245,158,11,0.14)' : 'rgba(245,158,11,0.12)',
                  color: isDark ? '#FCD34D' : '#92400E',
                }}
              >
                Low confidence
              </span>
            </div>
          )}
          <p className="text-sm leading-relaxed" style={{ color: textColor }}>
            {t.words && t.words.length > 0
              ? t.words.map((w, i) => <HighlightedWord key={i} word={w} />)
              : (
                <span>{displayText}</span>
              )}
          </p>
          {likelyIntended && (
            <p className="mt-2 text-[11px] leading-relaxed" style={{ color: mutedColor }}>
              <span className="font-semibold" style={{ color: isDark ? '#FCD34D' : '#92400E' }}>Likely meant:</span>{' '}
              <span>{likelyIntended}</span>
            </p>
          )}
          {grammarErrors.length > 0 && (
            <div className="mt-2 pt-2 space-y-0.5 border-t" style={{ borderColor: isDark ? '#2D2D42' : '#D1D5DB' }}>
              {grammarErrors.map((err, i) => (
                <p key={i} className="text-[10px] leading-snug">
                  <span className="underline decoration-wavy underline-offset-2 shrink-0"
                    style={{ color: '#D97706', textDecorationColor: '#F59E0B' }}>
                    {err.phrase}
                  </span>
                  <span style={{ color: mutedColor }}> — {err.error}</span>
                </p>
              ))}
            </div>
          )}
        </div>
        {/* Timestamp + play button */}
        <div className={`flex items-center gap-1.5 px-1 ${isRight ? 'flex-row-reverse' : 'flex-row'}`}>
          <button
            onClick={togglePlay}
            disabled={isLoading}
            className="flex items-center justify-center w-5 h-5 rounded-full transition-opacity"
            style={{ backgroundColor: isPlaying ? palette.avatarText : (isDark ? '#2D2D42' : '#E5E7EB'), opacity: isLoading ? 0.5 : 1 }}
            title={isPlaying ? 'Stop' : 'Play snippet'}
          >
            {isLoading ? (
              <svg className="animate-spin" width="8" height="8" viewBox="0 0 24 24" fill="none" stroke={mutedColor} strokeWidth="3">
                <path d="M21 12a9 9 0 1 1-6.219-8.56" />
              </svg>
            ) : isPlaying ? (
              <svg width="7" height="7" viewBox="0 0 24 24" fill="white">
                <rect x="5" y="4" width="4" height="16" rx="1"/><rect x="15" y="4" width="4" height="16" rx="1"/>
              </svg>
            ) : (
              <svg width="7" height="7" viewBox="0 0 24 24" fill={mutedColor}>
                <polygon points="5,3 19,12 5,21"/>
              </svg>
            )}
          </button>
          <span className="text-[10px]" style={{ color: mutedColor }}>
            {(t.offset_ms / 1000).toFixed(1)}s{dur ? ` · ${dur}` : ''}
          </span>
        </div>
      </div>
    </div>
  )
}

// ── Props ─────────────────────────────────────────────────────────────────────

interface Props {
  classId: string
  isDark: boolean
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function OralExamsTab({ classId, isDark }: Props) {
  const { getToken } = useAuth()
  const { setPageContext, toggle } = useAgent()
  const T = {
    cardBg:       isDark ? '#1A1A2E' : '#FFFFFF',
    cardBorder:   isDark ? '#2D2D42' : '#E0DDD6',
    rowBorder:    isDark ? '#252538' : '#F0EAE4',
    textPrimary:  isDark ? '#E8E6F0' : '#1A1714',
    textMuted:    isDark ? '#9B99B0' : '#6B7280',
    textAccent:   isDark ? '#A78BFA' : '#3A6B4A',
    emptyIconBg:  isDark ? '#252538' : '#F0EAE4',
    inputBg:      isDark ? '#1A1A2E' : '#FFFFFF',
    inputBorder:  isDark ? '#2D2D42' : '#E0DDD6',
    raisedBg:     isDark ? '#252538' : '#F0EAE4',
    hoverBg:      isDark ? '#31314B' : '#F7F4EE',
    btnPrimary:   'linear-gradient(135deg, #0C2F2F 0%, #145454 100%)',
    btnDanger:    isDark ? '#2D2D42' : '#FEE2E2',
    btnDangerText:isDark ? '#F87171' : '#991B1B',
  }

  const [exams, setExams]               = useState<Exam[]>([])
  const [loading, setLoading]           = useState(true)
  const [selectedId, setSelectedId]     = useState<string | null>(null)
  const [detail, setDetail]             = useState<Exam | null>(null)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [uploadingItems, setUploadingItems] = useState<Array<{ tempId: string; name: string }>>([])
  const [dragOver, setDragOver]         = useState(false)
  const [deletingId, setDeletingId]     = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [selectionMode, setSelectionMode] = useState(false)
  const [selectedIds, setSelectedIds]   = useState<Set<string>>(new Set())
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false)
  const [speakerNames, setSpeakerNames] = useState<Record<string, string>>({})
  const [showTagging, setShowTagging] = useState(false)
  const [taggingNames, setTaggingNames] = useState<Record<string, string>>({})
  const [snippetPlaying, setSnippetPlaying] = useState<string | null>(null)
  const [snippetLoading, setSnippetLoading] = useState<string | null>(null)
  const [taggingLoading, setTaggingLoading] = useState(false)
  const snippetBlobUrls = useRef<Record<string, string>>({})
  const [savingNames, setSavingNames]   = useState(false)
  const [cardCollapsed, setCardCollapsed] = useState<Record<string, boolean>>({})
  const [conversationCollapsed, setConversationCollapsed] = useState(false)
  const [uploadError, setUploadError]   = useState('')
  const [fullAudioState, setFullAudioState] = useState<'idle' | 'loading' | 'playing' | 'paused'>('idle')
  const [fullAudioCurrentTime, setFullAudioCurrentTime] = useState(0)
  const [copiedCard, setCopiedCard] = useState<Record<string, boolean>>({})
  const [fullAudioDuration, setFullAudioDuration] = useState(0)
  const [activeSegmentIdx, setActiveSegmentIdx] = useState<number | null>(null)
  const [snippetLoadingIdx, setSnippetLoadingIdx] = useState<number | null>(null)
  const fileInputRef                    = useRef<HTMLInputElement>(null)
  const selectedIdRef                   = useRef<string | null>(null)
  const fullAudioRef                    = useRef<HTMLAudioElement | null>(null)
  const fullAudioUrlRef                 = useRef<string | null>(null)
  const stopAtRef                       = useRef<number | null>(null)
  const bubbleRefs                      = useRef<Array<HTMLDivElement | null>>([])
  const [autoScroll, setAutoScroll]     = useState(true)

  const scrollToBubbleForPhrase = useCallback((_phrase: string, _speakerId: string, segmentIndex: number) => {
    if (segmentIndex < 0) return
    setConversationCollapsed(false)
    setActiveSegmentIdx(segmentIndex)
    bubbleRefs.current[segmentIndex]?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [])
  selectedIdRef.current = selectedId

  // Stop full audio when the component unmounts (e.g. navigating away)
  useEffect(() => {
    return () => {
      if (fullAudioRef.current) { fullAudioRef.current.pause(); fullAudioRef.current = null }
      if (fullAudioUrlRef.current) { URL.revokeObjectURL(fullAudioUrlRef.current); fullAudioUrlRef.current = null }
    }
  }, [])

  // Tell the AI widget we're on the oral exams tab whenever this component is mounted
  useEffect(() => {
    setPageContext(prev => prev?.page_type === 'oral_exam' ? prev : { page_type: 'oral_exam' })
    return () => { setPageContext(null) }
  }, [setPageContext])

  // Clear audio cache and stop full audio when the selected exam changes
  useEffect(() => {
    if (fullAudioRef.current) { fullAudioRef.current.pause(); fullAudioRef.current = null }
    fullAudioUrlRef.current = null
    setFullAudioState('idle')
    setFullAudioCurrentTime(0)
    setFullAudioDuration(0)
  }, [selectedId])

  async function playSegment(idx: number) {
    if (!detail) return
    const t = detail.transcripts?.[idx]
    if (!t) return

    if (activeSegmentIdx === idx && fullAudioState === 'playing' && fullAudioRef.current) {
      fullAudioRef.current.pause()
      stopAtRef.current = null
      setFullAudioState('paused')
      return
    }

    setSnippetLoadingIdx(idx)
    if (!fullAudioRef.current) {
      try {
        if (!fullAudioUrlRef.current) {
          const token = await getToken()
          if (!token) throw new Error('Not authenticated')
          const res = await fetch(`${BASE_URL}/api/exams/${detail.id}/audio`, {
            headers: { Authorization: `Bearer ${token}` },
          })
          if (!res.ok) throw new Error('Audio not available')
          const blob = await res.blob()
          fullAudioUrlRef.current = URL.createObjectURL(blob)
        }
        const audio = new Audio(fullAudioUrlRef.current)
        fullAudioRef.current = audio
        audio.onended = () => {
          setFullAudioState('idle')
          setFullAudioCurrentTime(0)
          stopAtRef.current = null
        }
        audio.onerror = () => {
          setFullAudioState('idle')
          setFullAudioCurrentTime(0)
          stopAtRef.current = null
        }
        audio.onloadedmetadata = () => setFullAudioDuration(audio.duration)
      } catch {
        setSnippetLoadingIdx(null)
        return
      }
    }

    const audio = fullAudioRef.current
    const startSec = t.offset_ms / 1000
    stopAtRef.current = t.offset_ms + (t.duration_ms ?? 0)
    audio.currentTime = startSec
    setFullAudioCurrentTime(startSec)
    setActiveSegmentIdx(idx)
    setSnippetLoadingIdx(null)
    try {
      await audio.play()
      setFullAudioState('playing')
    } catch {
      setSnippetLoadingIdx(null)
    }
  }

  // ── Data fetching ──────────────────────────────────────────────────────────

  const preloadSnippets = useCallback(async (exam: typeof detail, token: string) => {
    if (!exam?.transcripts) return
    const speakerIDs = Array.from(new Set(exam.transcripts.map(t => t.speaker_id)))
    Object.values(snippetBlobUrls.current).forEach(u => URL.revokeObjectURL(u))
    snippetBlobUrls.current = {}
    await Promise.all(speakerIDs.map(async (speakerID) => {
      const segments = exam.transcripts!
        .map((t, index) => ({ t, index }))
        .filter(({ t }) => t.speaker_id === speakerID)
      if (segments.length === 0) return
      const longEnough = segments.find(({ t }) => t.duration_ms >= 3000)
      const best = longEnough ?? segments.reduce((a, b) => a.t.duration_ms >= b.t.duration_ms ? a : b)
      try {
        const res = await fetch(BASE_URL + '/api/exams/' + exam.id + '/audio/' + best.index, {
          headers: { Authorization: 'Bearer ' + token }
        })
        const blob = await res.blob()
        snippetBlobUrls.current[speakerID] = URL.createObjectURL(blob)
      } catch { /* skip on error */ }
    }))
  }, [getToken])

  const fetchExams = useCallback(async () => {
    const token = await getToken()
    if (!token) return
    try {
      const list = await api.exams.list(token, classId)
      setExams(list ?? [])
    } catch { /* ignore */ }
    setLoading(false)
  }, [getToken, classId])

  const fetchDetail = useCallback(async (id: string) => {
    const token = await getToken()
    if (!token) return
    setLoadingDetail(true)
    try {
      const exam = await api.exams.get(token, id)
      setDetail(exam)
      setSpeakerNames(exam.speaker_names ?? {})
      if (exam.status === 'completed' && exam.transcripts && exam.transcripts.length > 0) {
      const seen = JSON.parse(localStorage.getItem('cf_tagged_exams') ?? '[]') as string[]
      if (!seen.includes(exam.id)) {
        setTaggingNames({})
        setTaggingLoading(true)
        setShowTagging(true)
        const t = await getToken()
        if (t) await preloadSnippets(exam, t)
        setTaggingLoading(false)
      }
    }
    } catch { /* ignore */ }
    setLoadingDetail(false)
  }, [getToken, preloadSnippets])

  useEffect(() => { fetchExams() }, [fetchExams])

  useEffect(() => {
    if (selectedId) fetchDetail(selectedId)
    else setDetail(null)
  }, [selectedId, fetchDetail])


  // ── SSE ────────────────────────────────────────────────────────────────────

  useEffect(() => {
    let cancelled = false
    let retryTimeout: ReturnType<typeof setTimeout>

    async function connect() {
      try {
        const token = await getToken()
        if (!token || cancelled) return
        const res = await fetch(`${BASE_URL}/api/events`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (!res.body || cancelled) return

        const reader = res.body.getReader()
        const dec = new TextDecoder()
        let buf = ''

        while (true) {
          const { done, value } = await reader.read()
          if (done || cancelled) break
          buf += dec.decode(value, { stream: true })
          const lines = buf.split('\n')
          buf = lines.pop() ?? ''
          for (const line of lines) {
            if (!line.startsWith('data: ')) continue
            try {
              const ev = JSON.parse(line.slice(6)) as ExamEvent
              setExams(prev =>
                prev.map(e => e.id === ev.id ? { ...e, status: ev.status, updated_at: ev.updated_at } : e)
              )
              if (selectedIdRef.current === ev.id && (ev.status === 'completed' || ev.status === 'failed')) {
                fetchDetail(ev.id)
              }
            } catch { /* ignore malformed */ }
          }
        }
      } catch { /* ignore */ }

      if (!cancelled) {
        retryTimeout = setTimeout(connect, 5000)
      }
    }

    connect()
    return () => {
      cancelled = true
      clearTimeout(retryTimeout)
    }
  }, [getToken, fetchDetail])

  // ── Actions ────────────────────────────────────────────────────────────────

  async function handleUpload(files: FileList | null) {
    if (!files || files.length === 0) return
    setUploadError('')

    const items = Array.from(files).map(f => ({ tempId: crypto.randomUUID(), name: f.name.replace(/\.[^.]+$/, ''), file: f }))
    setUploadingItems(prev => [...items.map(({ tempId, name }) => ({ tempId, name })), ...prev])

    for (const { tempId, name: _, file } of items) {
      try {
        const token = await getToken()
        if (!token) continue
        const uploaded = await api.exams.upload(token, classId, [file])
        setExams(prev => [...(uploaded ?? []), ...prev])
      } catch (e) {
        setUploadError((e as Error).message)
      }
      setUploadingItems(prev => prev.filter(i => i.tempId !== tempId))
    }
  }

  async function handleDelete(id: string) {
    const token = await getToken()
    if (!token) return
    setDeletingId(id)
    try {
      await api.exams.delete(token, id)
      setExams(prev => prev.filter(e => e.id !== id))
      if (selectedId === id) setSelectedId(null)
    } catch { /* ignore */ }
    setDeletingId(null)
  }

  async function handleBulkDelete() {
    const token = await getToken()
    if (!token || selectedIds.size === 0) return
    setBulkDeleting(true)
    try {
      await api.exams.bulkDelete(token, Array.from(selectedIds))
      setExams(prev => prev.filter(e => !selectedIds.has(e.id)))
      if (selectedId && selectedIds.has(selectedId)) setSelectedId(null)
      setSelectedIds(new Set())
      setSelectionMode(false)
      setConfirmBulkDelete(false)
    } catch { /* ignore */ }
    setBulkDeleting(false)
  }

  async function handleProcess(id: string) {
    const token = await getToken()
    if (!token) return
    await api.exams.process(token, id)
    setExams(prev => prev.map(e => e.id === id ? { ...e, status: 'pending' } : e))
    if (detail?.id === id) setDetail(prev => prev ? { ...prev, status: 'pending' } : prev)
  }

  async function handleSaveNames(overrideNames?: Record<string, string>) {
    if (!detail) return
    const token = await getToken()
    if (!token) return
    setSavingNames(true)
    try {
      const names = overrideNames ?? speakerNames
      const updated = await api.exams.updateSpeakers(token, detail.id, names)
      setDetail(updated)
      setSpeakerNames(updated.speaker_names ?? {})
      setExams(prev => prev.map(e => e.id === updated.id ? { ...e, ...updated } : e))
    } catch { /* ignore */ }
    setSavingNames(false)
  }

  const playSnippet = useCallback((speakerID: string) => {
    const url = snippetBlobUrls.current[speakerID]
    if (!url) return
    setSnippetLoading(speakerID)
    setSnippetPlaying(null)
    const audio = new Audio(url)
    audio.oncanplaythrough = () => { setSnippetLoading(null); setSnippetPlaying(speakerID) }
    audio.onended = () => { setSnippetPlaying(null) }
    audio.onerror = () => { setSnippetLoading(null); setSnippetPlaying(null) }
    audio.play()
  }, [])

  const markExamTagged = useCallback((id: string) => {
    const seen = JSON.parse(localStorage.getItem('cf_tagged_exams') ?? '[]') as string[]
    if (!seen.includes(id)) {
      localStorage.setItem('cf_tagged_exams', JSON.stringify([...seen, id]))
    }
  }, [])

  const confirmTagging = useCallback(async () => {
    if (detail) markExamTagged(detail.id)
    await handleSaveNames(taggingNames)
    setShowTagging(false)
  }, [detail, handleSaveNames, markExamTagged, taggingNames])

  const handleExportPDF = () => {
    if (!detail || !detail.scores || detail.scores.length === 0) return

    const sc = (v: number) => v >= 80 ? '#10B981' : v >= 60 ? '#F59E0B' : '#EF4444'

    const rows = (scores: Array<{label: string, value: number}>) =>
      scores.map(s => `<tr><td>${s.label}</td><td style="color:${sc(s.value)};font-weight:700">${s.value}</td></tr>`).join('')

    const studentSections = detail.scores.map(score => {
      const name = speakerNames[score.speaker_id] ?? speakerLabel(score.speaker_id, detail.speaker_names)
      const pronIssues = (score.words ?? []).filter(w => w.error_type && w.error_type !== '' && w.error_type !== 'None')
      const pronIssueSummaries = summarizePronunciationIssues(pronIssues)
      const grammarErrors = score.grammar_errors ?? []
      const reviewSegments = (detail.transcripts ?? []).filter(t =>
        t.speaker_id === score.speaker_id && ((t.likely_intended_text && t.likely_intended_text.trim() !== '') || t.low_confidence),
      )

      const pronTable = pronIssueSummaries.length > 0 ? `
        <h3>Pronunciation Issues — <span style="color:${sc(score.pron_score)}">${Math.round(score.pron_score)}</span></h3>
        <table><thead><tr><th>Heard As</th><th>Error Type</th><th>Occurrences</th><th>Lowest Accuracy</th><th>Teacher Note</th></tr></thead><tbody>
          ${pronIssueSummaries.map(w => `<tr><td>${w.display}</td><td>${w.errorType}</td><td>${w.count}</td><td style="color:${sc(w.minAccuracy)}">${Math.round(w.minAccuracy)}%</td><td>${w.note}</td></tr>`).join('')}
        </tbody></table>` : ''

      const grammarTable = grammarErrors.length > 0 ? `
        <h3>Grammar Errors — <span style="color:${sc(score.grammar_score)}">${Math.round(score.grammar_score)}</span></h3>
        <table><thead><tr><th>Error Type</th><th>❌ Observed</th><th>Likely Meant</th><th>✅ Correction</th></tr></thead><tbody>
          ${grammarErrors.map(e => `<tr><td style="color:#6b7280;font-size:11px">${e.error}</td><td style="color:#D97706">${e.phrase}</td><td>${e.likely_intended ?? ''}</td><td style="color:#10B981">${e.correction ?? ''}</td></tr>`).join('')}
        </tbody></table>` : ''

      const reviewTable = reviewSegments.length > 0 ? `
        <h3>Teacher Review Segments</h3>
        <table><thead><tr><th>Observed</th><th>Likely Meant</th><th>Note</th><th>Time</th></tr></thead><tbody>
          ${reviewSegments.map(t => `<tr><td>${t.spoken_text || t.text}</td><td>${t.likely_intended_text ?? ''}</td><td>${t.low_confidence_reason ?? ''}</td><td>${(t.offset_ms / 1000).toFixed(1)}s</td></tr>`).join('')}
        </tbody></table>` : ''

      const scoreOnlyCategories = [
        { label: 'Fluency',        value: Math.round(score.fluency_score) },
        { label: 'Prosody',        value: Math.round(score.prosody_score) },
        { label: 'Completeness',   value: Math.round(score.completeness_score) },
        { label: 'Vocabulary',     value: Math.round(score.vocabulary_score) },
        { label: 'Topic Knowledge',value: Math.round(score.topic_score) },
      ]
      const tipCards = scoreOnlyCategories.map(cat => `
        <div class="tip-card">
          <div class="tip-header"><strong>${cat.label}</strong> <span style="color:${sc(cat.value)};font-weight:700">${cat.value}</span></div>
          <div class="tip-body">${categoryTip(cat.label, cat.value)}</div>
        </div>`).join('')

      const feedbackSection = score.feedback ? `<div class="feedback"><strong>Overall Feedback:</strong> ${score.feedback}</div>` : ''

      return `
        <div class="student">
          <div class="student-header">
            <span class="student-name">${name}</span>
            <span class="student-score" style="color:${sc(score.pron_score)}">Overall: ${Math.round(score.pron_score)}</span>
          </div>
          <h3>Scores</h3>
          <table><tbody>
            ${rows([
              { label: 'Pronunciation', value: Math.round(score.pron_score) },
              { label: 'Accuracy',      value: Math.round(score.accuracy_score) },
              { label: 'Grammar',       value: Math.round(score.grammar_score) },
              { label: 'Fluency',       value: Math.round(score.fluency_score) },
              { label: 'Prosody',       value: Math.round(score.prosody_score) },
              { label: 'Completeness',  value: Math.round(score.completeness_score) },
              { label: 'Vocabulary',    value: Math.round(score.vocabulary_score) },
              { label: 'Topic Knowledge', value: Math.round(score.topic_score) },
            ])}
          </tbody></table>
          ${reviewTable}
          ${pronTable}
          ${grammarTable}
          <h3>Category Analysis</h3>
          <div class="tips-grid">${tipCards}</div>
          ${feedbackSection}
        </div>`
    }).join('')

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
      <title>Oral Exam Report — ${detail.title ?? 'Exam'}</title>
      <style>
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: Arial, sans-serif; font-size: 13px; color: #1a1a1a; padding: 32px; max-width: 860px; margin: 0 auto; }
        h1 { font-size: 20px; margin-bottom: 4px; }
        .meta { color: #666; font-size: 12px; margin-bottom: 32px; }
        .student { margin-bottom: 40px; page-break-inside: avoid; border-top: 2px solid #e5e7eb; padding-top: 20px; }
        .student-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
        .student-name { font-size: 17px; font-weight: 700; }
        .student-score { font-size: 15px; font-weight: 700; }
        h3 { font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #6b7280; margin: 16px 0 8px; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
        th, td { text-align: left; padding: 6px 10px; border-bottom: 1px solid #f3f4f6; font-size: 12px; }
        th { background: #f9fafb; font-weight: 600; color: #374151; }
        .tips-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 12px; }
        .tip-card { border: 1px solid #e5e7eb; border-radius: 8px; padding: 10px 12px; }
        .tip-header { font-size: 12px; margin-bottom: 4px; }
        .tip-body { font-size: 11px; color: #6b7280; line-height: 1.5; }
        .feedback { background: #f9fafb; border-left: 3px solid #6b7280; padding: 10px 12px; font-size: 12px; line-height: 1.6; color: #374151; border-radius: 0 8px 8px 0; margin-top: 12px; }
        @media print { body { padding: 16px; } }
      </style>
    </head><body>
      <h1>Oral Exam Report</h1>
      <p class="meta">${detail.title ?? ''} · ${new Date(detail.created_at).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}</p>
      ${studentSections}
    </body></html>`

    const w = window.open('', '_blank')
    if (!w) return
    w.document.open()
    w.document.write(html)
    w.document.close()
    w.focus()
    w.print()
  }

  const copyCard = async (key: string, text: string) => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return
    try {
      await navigator.clipboard.writeText(text)
      setCopiedCard(prev => ({ ...prev, [key]: true }))
      setTimeout(() => {
        setCopiedCard(prev => ({ ...prev, [key]: false }))
      }, 1500)
    } catch {
      // ignore
    }
  }


  const toggleFullAudio = useCallback(async () => {
    if (fullAudioState === 'playing' && fullAudioRef.current) {
      fullAudioRef.current.pause()
      setFullAudioState('paused')
      return
    }

    if (fullAudioState === 'paused' && fullAudioRef.current) {
      stopAtRef.current = null
      try {
        await fullAudioRef.current.play()
        setFullAudioState('playing')
      } catch {
        setFullAudioState('idle')
      }
      return
    }

    stopAtRef.current = null
    setFullAudioState('loading')
    try {
      if (!fullAudioUrlRef.current) {
        const token = await getToken()
        if (!token) throw new Error('Not authenticated')
        const res = await fetch(`${BASE_URL}/api/exams/${detail!.id}/audio`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (!res.ok) throw new Error('Audio not available')
        const blob = await res.blob()
        fullAudioUrlRef.current = URL.createObjectURL(blob)
      }
      if (!fullAudioRef.current) {
        const audio = new Audio(fullAudioUrlRef.current)
        fullAudioRef.current = audio
        audio.onended = () => {
          setFullAudioState('idle')
          setFullAudioCurrentTime(0)
          audio.currentTime = 0
        }
        audio.onerror = () => {
          setFullAudioState('idle')
          setFullAudioCurrentTime(0)
        }
        audio.onloadedmetadata = () => {
          setFullAudioDuration(audio.duration)
        }
      }
      const audio = fullAudioRef.current
      audio.currentTime = 0
      setFullAudioCurrentTime(0)
      await audio.play()
      setFullAudioState('playing')
    } catch {
      setFullAudioState('idle')
      setFullAudioCurrentTime(0)
    }
  }, [fullAudioState, getToken, detail])


  useEffect(() => {
    const audio = fullAudioRef.current
    if (fullAudioState === 'idle') {
      setActiveSegmentIdx(null)
      return undefined
    }
    if (fullAudioState !== 'playing' && fullAudioState !== 'paused') return undefined
    if (!audio || !detail) return undefined

    const handleTimeUpdate = () => {
      setFullAudioCurrentTime(audio.currentTime)
      const currentMs = audio.currentTime * 1000
      if (stopAtRef.current !== null && currentMs >= stopAtRef.current) {
        audio.pause()
        stopAtRef.current = null
        setFullAudioState('paused')
        return
      }
      const idx = detail.transcripts?.findIndex(t => {
        const start = t.offset_ms
        const end = start + (t.duration_ms ?? 0)
        return currentMs >= start && currentMs < end
      }) ?? -1
      setActiveSegmentIdx(idx >= 0 ? idx : null)
    }

    audio.addEventListener('timeupdate', handleTimeUpdate)
    handleTimeUpdate()
    return () => audio.removeEventListener('timeupdate', handleTimeUpdate)
  }, [fullAudioState, detail])

  // Auto-scroll the active transcript bubble into view while audio plays
  useEffect(() => {
    if (!autoScroll || activeSegmentIdx === null) return
    const el = bubbleRefs.current[activeSegmentIdx]
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [activeSegmentIdx, autoScroll])

  // ── Spacebar play/pause ────────────────────────────────────────────────────
  useEffect(() => {
    if (!detail || detail.status !== 'completed') return
    const handler = (e: KeyboardEvent) => {
      // Only trigger when not typing in an input/textarea
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable) return
      if (e.code === 'Space') {
        e.preventDefault()
        toggleFullAudio()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [detail, toggleFullAudio])

  // ── Speaker label ──────────────────────────────────────────────────────────

  function speakerLabel(id: string, names?: Record<string, string>) {
    return names?.[id] || id
  }

  // ── Unique speakers in transcript ──────────────────────────────────────────

  function uniqueSpeakers(transcripts: Transcript[]) {
    const seen = new Set<string>()
    transcripts.forEach(t => seen.add(t.speaker_id))
    return Array.from(seen)
  }

  function formatTime(secs: number) {
    const safeSeconds = Number.isFinite(secs) ? Math.max(0, secs) : 0
    const minutes = Math.floor(safeSeconds / 60)
    const seconds = Math.floor(safeSeconds % 60)
    return `${minutes}:${seconds.toString().padStart(2, '0')}`
  }

  // ── Render: list ───────────────────────────────────────────────────────────

  function renderList() {
    return (
      <div className="rounded-2xl border overflow-hidden" style={{ borderColor: T.cardBorder, backgroundColor: T.cardBg }}>
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b" style={{ borderColor: T.rowBorder }}>
          <div>
            <h3 className="text-sm font-semibold" style={{ color: T.textPrimary }}>Oral Exams</h3>
            <p className="text-xs mt-0.5" style={{ color: T.textMuted }}>Upload audio recordings for transcription and scoring</p>
          </div>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 py-2 px-3.5 rounded-xl text-sm font-semibold text-white transition-opacity"
            style={{ background: T.btnPrimary }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            Upload Audio
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.m4a,.webm,.ogg"
            multiple
            className="hidden"
            onChange={e => handleUpload(e.target.files)}
          />
        </div>

        {/* Drop zone */}
        <div
          className="mx-4 mt-4 mb-2 rounded-xl border-2 border-dashed flex items-center justify-center py-5 transition-colors cursor-pointer"
          style={{
            borderColor: dragOver ? T.textAccent : T.cardBorder,
            backgroundColor: dragOver ? (isDark ? 'rgba(167,139,250,0.05)' : 'rgba(58,107,74,0.04)') : 'transparent',
          }}
          onDragOver={e => { e.preventDefault(); setDragOver(true) }}
          onDragLeave={() => setDragOver(false)}
          onDrop={e => { e.preventDefault(); setDragOver(false); handleUpload(e.dataTransfer.files) }}
          onClick={() => fileInputRef.current?.click()}
        >
          <p className="text-xs" style={{ color: T.textMuted }}>
            Drop audio files here, or <span style={{ color: T.textAccent }}>click to browse</span>
          </p>
        </div>

        {uploadError && (
          <p className="text-xs text-red-600 px-6 pb-2">{uploadError}</p>
        )}

        {/* List */}
        {loading ? (
          <div className="py-12 text-center">
            <svg className="animate-spin mx-auto mb-2" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ color: T.textMuted }}>
              <path d="M21 12a9 9 0 1 1-6.219-8.56" />
            </svg>
            <p className="text-xs" style={{ color: T.textMuted }}>Loading…</p>
          </div>
        ) : exams.length === 0 && uploadingItems.length === 0 ? (
          <div className="py-14 text-center">
            <div className="w-12 h-12 rounded-2xl flex items-center justify-center mx-auto mb-3" style={{ backgroundColor: T.emptyIconBg }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: T.textMuted }}>
                <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" y1="19" x2="12" y2="23" /><line x1="8" y1="23" x2="16" y2="23" />
              </svg>
            </div>
            <p className="text-sm font-medium" style={{ color: T.textPrimary }}>No oral exams yet</p>
            <p className="text-xs mt-1" style={{ color: T.textMuted }}>Upload audio recordings to get started</p>
          </div>
        ) : (
          <div className="space-y-0.5 px-3 py-2">
            {uploadingItems.map(({ tempId, name }) => {
              const sc = STATUS_COLORS['uploading']
              return (
                <div key={tempId} className="flex items-center gap-3 px-3 py-3 rounded-xl" style={{ backgroundColor: 'transparent' }}>
                  <div className="w-8 h-8 rounded-xl flex-shrink-0 flex items-center justify-center" style={{ backgroundColor: T.emptyIconBg }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: T.textMuted }}>
                      <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                    </svg>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate" style={{ color: T.textPrimary }}>{name}</p>
                  </div>
                  <span className="flex-shrink-0 text-xs font-medium px-2.5 py-1 rounded-lg flex items-center gap-1.5" style={{ backgroundColor: sc.bg, color: sc.text }}>
                    <svg className="animate-spin flex-shrink-0" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                    </svg>
                    Uploading
                  </span>
                </div>
              )
            })}
            {exams.length > 0 && (
              <div className="flex items-center justify-between px-3 py-2 mb-1">
                <div className="flex items-center gap-2">
                  <button onClick={() => { setSelectionMode(v => !v); setSelectedIds(new Set()); setConfirmBulkDelete(false) }} className="text-xs font-medium px-2 py-1 rounded-lg transition-colors" style={{ color: selectionMode ? '#EF4444' : T.textMuted, backgroundColor: selectionMode ? 'rgba(239,68,68,0.1)' : T.hoverBg }}>{selectionMode ? 'Cancel' : 'Select'}</button>
                  {selectionMode && (
                    <button onClick={() => setSelectedIds(selectedIds.size === exams.length ? new Set() : new Set(exams.map(e => e.id)))} className="text-xs font-medium px-2 py-1 rounded-lg transition-colors" style={{ color: T.textMuted, backgroundColor: T.hoverBg }}>{selectedIds.size === exams.length ? 'Deselect All' : 'Select All'}</button>
                  )}
                </div>
                {selectionMode && selectedIds.size > 0 && (
                  <div className="flex items-center gap-2">
                    {confirmBulkDelete ? (
                      <>
                        <span className="text-xs font-semibold" style={{ color: '#EF4444' }}>Delete {selectedIds.size}?</span>
                        <button onClick={handleBulkDelete} disabled={bulkDeleting} className="bg-red-600 text-white rounded px-2 py-0.5 text-xs font-semibold flex items-center justify-center">{bulkDeleting ? <svg className="animate-spin" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="M21 12a9 9 0 1 1-6.219-8.56" /></svg> : 'Yes'}</button>
                        <button onClick={() => setConfirmBulkDelete(false)} className="bg-gray-200 text-gray-700 rounded px-2 py-0.5 text-xs font-semibold hover:bg-gray-300">No</button>
                      </>
                    ) : (
                      <button onClick={() => setConfirmBulkDelete(true)} className="text-xs font-semibold px-2 py-1 rounded-lg" style={{ color: '#EF4444', backgroundColor: 'rgba(239,68,68,0.1)' }}>Delete ({selectedIds.size})</button>
                    )}
                  </div>
                )}
              </div>
            )}
            {exams.map(exam => {
              const sc = STATUS_COLORS[exam.status] ?? { bg: '#F3F4F6', text: '#374151' }
              const isProcessing = exam.status === 'pending' || exam.status === 'processing'
              return (
                <div
                  key={exam.id}
                  className="flex items-center gap-3 px-3 py-3 rounded-xl cursor-pointer transition-colors"
                  style={{ backgroundColor: 'transparent' }}
                  onMouseEnter={e => (e.currentTarget.style.backgroundColor = T.hoverBg)}
                  onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
                  onClick={() => { setConfirmDeleteId(null); setSelectedId(exam.id) }}
                >
                  {selectionMode && (
                    <input type="checkbox" checked={selectedIds.has(exam.id)} onChange={e => { e.stopPropagation(); setSelectedIds(prev => { const next = new Set(prev); if (next.has(exam.id)) next.delete(exam.id); else next.add(exam.id); return next }) }} onClick={e => e.stopPropagation()} className="w-4 h-4 rounded flex-shrink-0 cursor-pointer" style={{ accentColor: '#3B82F6' }} />
                  )}
                  {/* Icon */}
                  <div className="w-8 h-8 rounded-xl flex-shrink-0 flex items-center justify-center" style={{ backgroundColor: T.emptyIconBg }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: T.textMuted }}>
                      <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                    </svg>
                  </div>

                  {/* Title + date */}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate" style={{ color: T.textPrimary }}>{exam.title}</p>
                    <p className="text-xs mt-0.5" style={{ color: T.textMuted }}>{fmtDate(exam.created_at)}</p>
                  </div>

                  {/* Status badge */}
                  <span
                    className="flex-shrink-0 text-xs font-medium px-2.5 py-1 rounded-lg flex items-center gap-1.5"
                    style={{ backgroundColor: sc.bg, color: sc.text }}
                  >
                    {isProcessing && (
                      <svg className="animate-spin flex-shrink-0" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                        <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                      </svg>
                    )}
                    {STATUS_LABEL[exam.status] ?? exam.status}
                  </span>

                  {/* Delete */}
                  {!selectionMode && <div className="relative flex-shrink-0">
                    {confirmDeleteId === exam.id ? (
                      <div className="flex items-center gap-1">
                        <span className="text-xs font-semibold" style={{ color: T.btnDangerText }}>Delete?</span>
                        <button
                          onClick={e => {
                            e.stopPropagation()
                            setConfirmDeleteId(null)
                            handleDelete(exam.id)
                          }}
                          disabled={deletingId === exam.id}
                          className="bg-red-600 text-white rounded px-2 py-0.5 text-xs font-semibold flex items-center justify-center transition-colors"
                        >
                          {deletingId === exam.id ? (
                            <svg className="animate-spin" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                              <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                            </svg>
                          ) : (
                            'Yes'
                          )}
                        </button>
                        <button
                          onClick={e => { e.stopPropagation(); setConfirmDeleteId(null) }}
                          className="bg-gray-200 text-gray-700 rounded px-2 py-0.5 text-xs font-semibold transition-colors hover:bg-gray-300"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={e => { e.stopPropagation(); setConfirmDeleteId(exam.id) }}
                        disabled={deletingId === exam.id}
                        className="flex-shrink-0 w-7 h-7 rounded-lg flex items-center justify-center transition-colors"
                        style={{ color: T.textMuted }}
                        onMouseEnter={e => { e.currentTarget.style.backgroundColor = T.btnDanger; e.currentTarget.style.color = T.btnDangerText }}
                        onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = T.textMuted }}
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6M14 11v6" /><path d="M9 6V4h6v2" />
                        </svg>
                      </button>
                    )}
                  </div>}
                </div>
              )
            })}
          </div>
        )}
      </div>
    )
  }

  // ── Render: detail ─────────────────────────────────────────────────────────

  function renderDetail() {
    if (!detail && loadingDetail) {
      return (
        <div className="flex flex-col items-center justify-center py-24">
          <svg className="animate-spin mb-3" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ color: T.textMuted }}>
            <path d="M21 12a9 9 0 1 1-6.219-8.56" />
          </svg>
          <p className="text-sm" style={{ color: T.textMuted }}>Loading exam…</p>
        </div>
      )
    }
    if (!detail) return null

    const sc = STATUS_COLORS[detail.status] ?? { bg: '#F3F4F6', text: '#374151' }
    const speakers = detail.transcripts ? uniqueSpeakers(detail.transcripts) : []
    const speakerIndexMap: Record<string, number> = {}
    speakers.forEach((sid, i) => { speakerIndexMap[sid] = i })
    const scoreMap: Record<string, SpeakerScore> = {}
    detail.scores?.forEach(s => { scoreMap[s.speaker_id] = s })
    const hasTranscripts = detail.transcripts && detail.transcripts.length > 0
    const hasScores = detail.scores && detail.scores.length > 0
    const showEmptySpeechState = !hasTranscripts && !hasScores
    const assessmentRows = (detail.scores ?? []).map(score => {
      const sid = score.speaker_id
      const defaultName = speakerLabel(sid, detail.speaker_names)
      const editableName = speakerNames[sid] ?? defaultName
      const collapsed = cardCollapsed[sid] ?? true
      const pronIssues = (score.words ?? []).filter(w => w.error_type && w.error_type !== '' && w.error_type !== 'None')
      const pronIssueSummaries = summarizePronunciationIssues(pronIssues)
      const grammarErrors = score.grammar_errors ?? []
      const reviewSegments = (detail.transcripts ?? [])
        .map((t, segmentIndex) => ({ t, segmentIndex }))
        .filter(({ t }) =>
          t.speaker_id === sid &&
          ((t.likely_intended_text && t.likely_intended_text.trim() !== '') || t.low_confidence),
        )
      const focusScales = [
        { label: 'Pronunciation', value: Math.round(score.pron_score) },
        { label: 'Grammar', value: Math.round(score.grammar_score) },
        { label: 'Fluency', value: Math.round(score.fluency_score) },
        { label: 'Completeness', value: Math.round(score.completeness_score) },
        { label: 'Vocabulary', value: Math.round(score.vocabulary_score) },
        { label: 'Topic Knowledge', value: Math.round(score.topic_score) },
      ]
      const headlineCategories = [
        {
          label: 'Pronunciation',
          value: Math.round(score.pron_score),
          note: pronIssueSummaries.length > 0
            ? `${pronIssueSummaries.length} recurring pattern${pronIssueSummaries.length === 1 ? '' : 's'} to review.`
            : 'No repeated pronunciation patterns were flagged.',
        },
        {
          label: 'Grammar',
          value: Math.round(score.grammar_score),
          note: grammarErrors.length > 0
            ? `${grammarErrors.length} grounded grammar flag${grammarErrors.length === 1 ? '' : 's'} found in observed speech.`
            : 'No grounded grammar flags were found.',
        },
        {
          label: 'Fluency',
          value: Math.round(score.fluency_score),
          note: categoryTip('Fluency', Math.round(score.fluency_score)),
        },
        {
          label: 'Completeness',
          value: Math.round(score.completeness_score),
          note: categoryTip('Completeness', Math.round(score.completeness_score)),
        },
      ]
      const supportingCategories = [
        { label: 'Accuracy', value: Math.round(score.accuracy_score) },
        { label: 'Prosody', value: Math.round(score.prosody_score) },
        { label: 'Vocabulary', value: Math.round(score.vocabulary_score) },
        { label: 'Topic Knowledge', value: Math.round(score.topic_score) },
      ]
      const coachingCategories = [
        { label: 'Fluency', value: Math.round(score.fluency_score) },
        { label: 'Prosody', value: Math.round(score.prosody_score) },
        { label: 'Completeness', value: Math.round(score.completeness_score) },
        { label: 'Vocabulary', value: Math.round(score.vocabulary_score) },
        { label: 'Topic Knowledge', value: Math.round(score.topic_score) },
      ].sort((a, b) => a.value - b.value).slice(0, 3)
      const focusAreas = [...focusScales].sort((a, b) => a.value - b.value).slice(0, 2)
      const strengths = [...focusScales].sort((a, b) => b.value - a.value).slice(0, 2)
      const pasteReadySummary = buildPasteReadySummary({
        name: editableName,
        feedback: score.feedback,
        strengths,
        focusAreas,
        pronIssueSummaries,
        grammarErrors,
        reviewSegments,
      })

      return {
        sid,
        score,
        defaultName,
        editableName,
        collapsed,
        pronIssueSummaries,
        grammarErrors,
        reviewSegments,
        headlineCategories,
        supportingCategories,
        coachingCategories,
        focusAreas,
        strengths,
        pasteReadySummary,
      }
    })
    const totalReviewMoments = assessmentRows.reduce((sum, row) => sum + row.reviewSegments.length, 0)
    const totalPronunciationPatterns = assessmentRows.reduce((sum, row) => sum + row.pronIssueSummaries.length, 0)
    const totalGrammarFlags = assessmentRows.reduce((sum, row) => sum + row.grammarErrors.length, 0)

    return (
      <div className="space-y-4">
        {/* Back + header */}
        <div className="rounded-2xl border px-6 py-4" style={{ borderColor: T.cardBorder, backgroundColor: T.cardBg }}>
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setSelectedId(null)}
                className="flex-shrink-0 w-8 h-8 rounded-xl flex items-center justify-center transition-colors"
                style={{ backgroundColor: T.emptyIconBg, color: T.textMuted }}
                onMouseEnter={e => (e.currentTarget.style.color = T.textPrimary)}
                onMouseLeave={e => (e.currentTarget.style.color = T.textMuted)}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
              </button>
              <div>
                <h3 className="text-sm font-semibold" style={{ color: T.textPrimary }}>{detail.title}</h3>
                <p className="text-xs mt-0.5" style={{ color: T.textMuted }}>{fmtDate(detail.created_at)}</p>
              </div>
            </div>
            <span className="text-xs font-medium px-2.5 py-1 rounded-lg flex-shrink-0 flex items-center gap-1.5" style={{ backgroundColor: sc.bg, color: sc.text }}>
              {(detail.status === 'pending' || detail.status === 'processing') && (
                <svg className="animate-spin" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                  <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                </svg>
              )}
              {STATUS_LABEL[detail.status] ?? detail.status}
            </span>
            {detail.status === 'completed' && (
              <button
                type="button"
                onClick={() => {
                  setPageContext({ page_type: 'oral_exam', resource_id: detail.id })
                  toggle()
                }}
                className="flex items-center gap-1.5 py-2 px-3.5 rounded-xl text-xs font-semibold text-white transition-opacity"
                style={{ background: T.btnPrimary }}
              >
                ✨ Ask AI
              </button>
            )}
          </div>

          {detail.status === 'completed' && detail.transcripts && detail.transcripts.length > 0 && (
            <div className="mt-3 pt-3 flex items-center gap-2.5" style={{ borderTop: `1px solid ${T.rowBorder}` }}>
              <button
                onClick={toggleFullAudio}
                disabled={fullAudioState === 'loading'}
                className="flex items-center justify-center w-6 h-6 rounded-full flex-shrink-0 transition-opacity"
                style={{ backgroundColor: fullAudioState === 'playing' ? T.textAccent : T.raisedBg, opacity: fullAudioState === 'loading' ? 0.5 : 1 }}
                title={fullAudioState === 'playing' ? 'Pause full recording' : 'Play full recording'}
              >
                {fullAudioState === 'loading' ? (
                  <svg className="animate-spin" width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" style={{ color: T.textMuted }}><path d="M21 12a9 9 0 1 1-6.219-8.56" /></svg>
                ) : fullAudioState === 'playing' ? (
                  <svg width="7" height="7" viewBox="0 0 24 24" fill="white"><rect x="5" y="4" width="4" height="16" rx="1"/><rect x="15" y="4" width="4" height="16" rx="1"/></svg>
                ) : (
                  <svg width="7" height="7" viewBox="0 0 24 24" fill="currentColor" style={{ color: T.textMuted }}><polygon points="5,3 19,12 5,21"/></svg>
                )}
              </button>
              <div className="flex-1 space-y-1">
                <p className="text-xs" style={{ color: T.textMuted }}>Full recording</p>
                <input
                  type="range"
                  min={0}
                  max={fullAudioDuration || 1}
                  step={0.1}
                  value={fullAudioCurrentTime}
                  className="w-full cursor-pointer"
                  onChange={e => {
                    const nextTime = Number(e.target.value)
                    if (fullAudioRef.current) {
                      fullAudioRef.current.currentTime = nextTime
                    }
                    setFullAudioCurrentTime(nextTime)
                  }}
                />
                <div className="flex justify-between text-[11px]" style={{ color: T.textMuted }}>
                  <span>{formatTime(fullAudioCurrentTime)}</span>
                  <span>{formatTime(fullAudioDuration)}</span>
                </div>
              </div>
            </div>
          )}

          {/* Pending review notice */}
          {detail.status === 'pending_review' && (
            <div className="mt-4 rounded-xl px-4 py-3 flex items-start gap-3" style={{ backgroundColor: isDark ? '#2D2217' : '#FFFBEB', border: `1px solid ${isDark ? '#78350F' : '#FDE68A'}` }}>
              <svg className="flex-shrink-0 mt-0.5" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#D97706" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                <line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
              <div className="flex-1">
                <p className="text-xs font-medium" style={{ color: '#92400E' }}>Teacher voice not enrolled</p>
                <p className="text-xs mt-0.5" style={{ color: '#B45309' }}>Enroll your voice on the dashboard so it can be filtered automatically, or process without filtering.</p>
              </div>
              <button
                onClick={() => handleProcess(detail.id)}
                className="flex-shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg text-white"
                style={{ background: 'linear-gradient(135deg, #D97706 0%, #B45309 100%)' }}
              >
                Process Anyway
              </button>
            </div>
          )}

          {/* Failed notice */}
          {detail.status === 'failed' && detail.error && (
            <div className="mt-4 rounded-xl px-4 py-3" style={{ backgroundColor: isDark ? '#2D1717' : '#FEF2F2', border: `1px solid ${isDark ? '#991B1B' : '#FECACA'}` }}>
              <p className="text-xs font-medium" style={{ color: '#991B1B' }}>Processing failed</p>
              <p className="text-xs mt-0.5" style={{ color: isDark ? '#FCA5A5' : '#B91C1C' }}>{detail.error}</p>
            </div>
          )}

          {/* Processing spinner */}
          {(detail.status === 'pending' || detail.status === 'processing') && (
            <div className="mt-4 flex items-center gap-2.5 py-2">
              <svg className="animate-spin flex-shrink-0" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ color: T.textAccent }}>
                <path d="M21 12a9 9 0 1 1-6.219-8.56" />
              </svg>
              <p className="text-xs" style={{ color: T.textMuted }}>Processing audio… results will appear when ready.</p>
            </div>
          )}
        </div>


        {detail.status === 'completed' && (
          <>
            {showEmptySpeechState && (
              <div className="w-full rounded-2xl border px-5 py-4" style={{ borderColor: T.cardBorder, backgroundColor: T.cardBg }}>
                <p className="text-xs font-semibold mb-1" style={{ color: T.textMuted }}>No speech detected</p>
                <p className="text-sm" style={{ color: T.textPrimary }}>
                  No speech detected — the audio may not contain recognizable speech, or diarization could not separate speakers.
                </p>
              </div>
            )}

            {hasScores && (
              <section className="overflow-hidden rounded-[28px] border" style={{ borderColor: T.cardBorder, backgroundColor: T.cardBg }}>
                <div
                  className="px-6 py-6 md:px-8 md:py-8"
                  style={{
                    background: isDark
                      ? 'linear-gradient(135deg, #0F172A 0%, #162033 45%, #123D3D 100%)'
                      : 'linear-gradient(135deg, #F6EEDD 0%, #FFFDF8 48%, #E6F3EC 100%)',
                  }}
                >
                  <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
                    <div className="max-w-3xl">
                      <span
                        className="inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em]"
                        style={{
                          backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.72)',
                          color: isDark ? '#D1FAE5' : '#145454',
                        }}
                      >
                        Teacher assessment
                      </span>
                      <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-[2rem]" style={{ color: T.textPrimary }}>
                        Student reports first. Transcript evidence alongside.
                      </h2>
                      <p className="mt-2 max-w-2xl text-sm leading-relaxed sm:text-base" style={{ color: T.textMuted }}>
                        Observed speech stays literal for the teacher. “Likely meant” remains an AI hint, and the transcript stays beside the report so teachers can verify clips without losing context.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleExportPDF}
                      className="inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold text-white shadow-sm transition-opacity"
                      style={{ background: T.btnPrimary }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
                      </svg>
                      Export PDF
                    </button>
                  </div>

                  <div className="mt-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
                    {[
                      { label: 'Students Assessed', value: assessmentRows.length, note: 'speaker reports ready' },
                      { label: 'Review Moments', value: totalReviewMoments, note: 'observed vs likely meant or low confidence' },
                      { label: 'Pronunciation Patterns', value: totalPronunciationPatterns, note: 'repeated issue groups' },
                      { label: 'Grammar Flags', value: totalGrammarFlags, note: 'grounded in observed speech' },
                    ].map(card => (
                      <div
                        key={card.label}
                        className="rounded-2xl border px-4 py-4"
                        style={{
                          borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(20,84,84,0.08)',
                          backgroundColor: isDark ? 'rgba(8,15,28,0.4)' : 'rgba(255,255,255,0.7)',
                        }}
                      >
                        <p className="text-[11px] font-semibold uppercase tracking-[0.18em]" style={{ color: T.textMuted }}>{card.label}</p>
                        <p className="mt-2 text-3xl font-semibold tracking-tight" style={{ color: T.textPrimary }}>{card.value}</p>
                        <p className="mt-1 text-xs leading-relaxed" style={{ color: T.textMuted }}>{card.note}</p>
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 rounded-2xl border px-4 py-4" style={{ borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(20,84,84,0.08)', backgroundColor: isDark ? 'rgba(8,15,28,0.34)' : 'rgba(255,255,255,0.68)' }}>
                    <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
                      <div className="max-w-2xl">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.18em]" style={{ color: T.textMuted }}>How To Read This Report</p>
                        <p className="mt-1 text-xs leading-relaxed" style={{ color: T.textMuted }}>
                          Student reports start hidden by default. The best thing to copy into another school platform is the paste-ready note inside each report. The other panels are supporting evidence.
                        </p>
                      </div>
                      <span className="inline-flex items-center rounded-full px-3 py-1.5 text-xs font-medium self-start" style={{ backgroundColor: isDark ? 'rgba(245,158,11,0.14)' : 'rgba(245,158,11,0.12)', color: isDark ? '#FCD34D' : '#92400E' }}>
                        Reports open on demand
                      </span>
                    </div>
                    <div className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-5">
                      {[
                        { label: 'Teacher summary', note: 'Fast overall interpretation of the student performance.' },
                        { label: 'Review moments', note: 'Places where a teacher should replay the audio and confirm meaning.' },
                        { label: 'Teaching focus', note: 'Practical coaching priorities for the next lesson.' },
                        { label: 'Pronunciation patterns', note: 'Repeated sound or word problems grouped together.' },
                        { label: 'Grammar signals', note: 'Grammar issues grounded in the observed speech, not invented text.' },
                      ].map(item => (
                        <div key={item.label} className="rounded-2xl px-3 py-3" style={{ backgroundColor: isDark ? 'rgba(15,23,42,0.36)' : 'rgba(255,255,255,0.78)' }}>
                          <p className="text-xs font-semibold" style={{ color: T.textPrimary }}>{item.label}</p>
                          <p className="mt-1 text-[11px] leading-relaxed" style={{ color: T.textMuted }}>{item.note}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className={`px-4 py-4 md:px-6 md:py-6 lg:px-8 lg:py-8 ${hasTranscripts ? 'xl:grid xl:grid-cols-[minmax(0,1fr)_420px] xl:items-start xl:gap-5' : ''}`}>
                  <div className="space-y-5">
                    {assessmentRows.map(({ sid, score, defaultName, editableName, collapsed, pronIssueSummaries, grammarErrors, reviewSegments, headlineCategories, supportingCategories, coachingCategories, focusAreas, strengths, pasteReadySummary }, studentIdx) => {
                      const nameDirty = editableName !== defaultName
                      return (
                        <section
                          key={sid}
                          className={`overflow-hidden rounded-[26px] border ${studentIdx > 0 ? '' : ''}`}
                          style={{ borderColor: T.cardBorder, backgroundColor: T.cardBg }}
                        >
                          <div
                            className="px-5 py-5 md:px-6 md:py-6"
                            style={{
                              background: isDark
                                ? 'linear-gradient(135deg, rgba(37,37,56,0.92) 0%, rgba(24,36,52,0.92) 100%)'
                                : 'linear-gradient(135deg, #FCFAF6 0%, #F2F8F3 100%)',
                            }}
                          >
                            <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className="inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em]"
                                    style={{
                                      backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(20,84,84,0.08)',
                                      color: T.textAccent,
                                    }}
                                  >
                                    Student report
                                  </span>
                                  {reviewSegments.length > 0 && (
                                    <span
                                      className="inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em]"
                                      style={{
                                        backgroundColor: isDark ? 'rgba(245,158,11,0.14)' : 'rgba(245,158,11,0.12)',
                                        color: isDark ? '#FCD34D' : '#92400E',
                                      }}
                                    >
                                      {reviewSegments.length} review moment{reviewSegments.length === 1 ? '' : 's'}
                                    </span>
                                  )}
                                </div>

                                <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center">
                                  <div className="min-w-0 flex-1">
                                    <label className="text-[11px] font-semibold uppercase tracking-[0.18em]" style={{ color: T.textMuted }}>
                                      Student name
                                    </label>
                                    <div className="mt-2 flex items-center gap-2">
                                      <input
                                        type="text"
                                        value={editableName}
                                        placeholder={defaultName}
                                        onChange={e => setSpeakerNames(prev => ({ ...prev, [sid]: e.target.value }))}
                                        onKeyDown={e => e.key === 'Enter' && nameDirty && handleSaveNames({ ...speakerNames, [sid]: editableName })}
                                        className="min-w-0 flex-1 rounded-2xl border px-4 py-3 text-lg font-semibold outline-none transition-colors"
                                        style={{
                                          backgroundColor: isDark ? '#1A1A2E' : '#FFFFFF',
                                          borderColor: nameDirty ? T.textAccent : T.inputBorder,
                                          color: T.textPrimary,
                                        }}
                                      />
                                      {nameDirty && (
                                        <button
                                          type="button"
                                          onClick={() => handleSaveNames({ ...speakerNames, [sid]: editableName })}
                                          disabled={savingNames}
                                          className="rounded-2xl px-4 py-3 text-sm font-semibold text-white transition-opacity"
                                          style={{ background: T.btnPrimary, opacity: savingNames ? 0.6 : 1 }}
                                        >
                                          {savingNames ? 'Saving…' : 'Save'}
                                        </button>
                                      )}
                                    </div>
                                  </div>

                                  <div className="grid grid-cols-2 gap-2 sm:min-w-[280px]">
                                    {[
                                      { label: 'Pronunciation', value: Math.round(score.pron_score) },
                                      { label: 'Grammar', value: Math.round(score.grammar_score) },
                                      { label: 'Accuracy', value: Math.round(score.accuracy_score) },
                                      { label: 'Prosody', value: Math.round(score.prosody_score) },
                                    ].map(metric => (
                                      <div key={metric.label} className="rounded-2xl border px-3 py-3" style={{ borderColor: T.cardBorder, backgroundColor: isDark ? 'rgba(15,23,42,0.36)' : 'rgba(255,255,255,0.72)' }}>
                                        <p className="text-[10px] font-semibold uppercase tracking-[0.16em]" style={{ color: T.textMuted }}>{metric.label}</p>
                                        <p className="mt-1 text-2xl font-semibold tracking-tight" style={{ color: scoreColor(metric.value) }}>{metric.value}</p>
                                      </div>
                                    ))}
                                  </div>
                                </div>

                                <div className="mt-4 flex flex-wrap gap-2">
                                  {focusAreas.map(area => (
                                    <span
                                      key={`focus-${area.label}`}
                                      className="inline-flex items-center rounded-full px-3 py-1.5 text-xs font-medium"
                                      style={{ backgroundColor: isDark ? 'rgba(239,68,68,0.12)' : 'rgba(254,226,226,0.8)', color: scoreColor(area.value) }}
                                    >
                                      Needs support: {area.label} {area.value}
                                    </span>
                                  ))}
                                  {strengths.map(area => (
                                    <span
                                      key={`strength-${area.label}`}
                                      className="inline-flex items-center rounded-full px-3 py-1.5 text-xs font-medium"
                                      style={{ backgroundColor: isDark ? 'rgba(16,185,129,0.12)' : 'rgba(220,252,231,0.85)', color: scoreColor(area.value) }}
                                    >
                                      Stronger area: {area.label} {area.value}
                                    </span>
                                  ))}
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => setCardCollapsed(prev => ({ ...prev, [sid]: !collapsed }))}
                                className="inline-flex items-center gap-2 self-start rounded-2xl border px-3 py-2 text-xs font-semibold"
                                style={{ borderColor: T.cardBorder, color: T.textPrimary, backgroundColor: isDark ? 'rgba(15,23,42,0.36)' : 'rgba(255,255,255,0.72)' }}
                              >
                                {collapsed ? 'Open report' : 'Hide report'}
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                  {collapsed ? <path d="M5 15l7-7 7 7" /> : <path d="M19 9l-7 7-7-7" />}
                                </svg>
                              </button>
                            </div>

                            {collapsed ? (
                              <div className="mt-4 rounded-2xl border px-4 py-4" style={{ borderColor: T.cardBorder, backgroundColor: isDark ? 'rgba(8,15,28,0.34)' : 'rgba(255,255,255,0.72)' }}>
                                <div className="flex items-start justify-between gap-3">
                                  <div>
                                    <p className="text-sm font-semibold" style={{ color: T.textPrimary }}>Paste-ready note</p>
                                    <p className="mt-1 text-xs leading-relaxed" style={{ color: T.textMuted }}>
                                      Copy this first if you need to move the result into another school platform.
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => copyCard(`${sid}-paste-note`, pasteReadySummary)}
                                    className="text-xs font-semibold"
                                    style={{ color: T.textAccent }}
                                  >
                                    {copiedCard[`${sid}-paste-note`] ? 'Copied!' : 'Copy note'}
                                  </button>
                                </div>
                                <pre
                                  className="mt-3 whitespace-pre-wrap rounded-2xl px-3 py-3 text-xs leading-relaxed"
                                  style={{
                                    backgroundColor: isDark ? 'rgba(15,23,42,0.36)' : 'rgba(255,255,255,0.86)',
                                    color: T.textPrimary,
                                    fontFamily: 'inherit',
                                  }}
                                >
                                  {pasteReadySummary}
                                </pre>
                                <p className="mt-3 text-xs leading-relaxed" style={{ color: T.textMuted }}>
                                  Open the report for the supporting evidence behind this note: review moments, pronunciation patterns, grammar signals, and coaching priorities.
                                </p>
                              </div>
                            ) : (
                              <>
                                <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                                  {headlineCategories.map(metric => (
                                    <div key={metric.label} className="rounded-2xl border px-4 py-4" style={{ borderColor: T.cardBorder, backgroundColor: isDark ? 'rgba(8,15,28,0.34)' : 'rgba(255,255,255,0.74)' }}>
                                      <div className="flex items-center justify-between gap-3">
                                        <p className="text-sm font-semibold" style={{ color: T.textPrimary }}>{metric.label}</p>
                                        <span className="text-lg font-semibold" style={{ color: scoreColor(metric.value) }}>{metric.value}</span>
                                      </div>
                                      <p className="mt-2 text-xs leading-relaxed" style={{ color: T.textMuted }}>{metric.note}</p>
                                    </div>
                                  ))}
                                </div>

                                <div className="mt-3 flex flex-wrap gap-2">
                                  {supportingCategories.map(metric => (
                                    <div key={metric.label} className="inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs" style={{ backgroundColor: T.raisedBg, color: T.textPrimary }}>
                                      <span style={{ color: T.textMuted }}>{metric.label}</span>
                                      <span className="font-semibold" style={{ color: scoreColor(metric.value) }}>{metric.value}</span>
                                    </div>
                                  ))}
                                </div>
                              </>
                            )}
                          </div>

                          {!collapsed && (
                            <div className="grid gap-4 border-t px-5 py-5 md:px-6 md:py-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.85fr)]" style={{ borderColor: T.cardBorder }}>
                              <div className="space-y-4">
                                <div className="rounded-2xl border p-5" style={{ borderColor: T.cardBorder, backgroundColor: T.raisedBg }}>
                                  <div className="flex items-center justify-between gap-3">
                                    <div>
                                      <p className="text-sm font-semibold" style={{ color: T.textPrimary }}>Paste-ready note</p>
                                      <p className="mt-1 text-xs leading-relaxed" style={{ color: T.textMuted }}>
                                        This is the most useful block to copy into the teacher's existing school platform.
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => copyCard(`${sid}-paste-note`, pasteReadySummary)}
                                      className="text-xs font-semibold"
                                      style={{ color: T.textAccent }}
                                    >
                                      {copiedCard[`${sid}-paste-note`] ? 'Copied!' : 'Copy note'}
                                    </button>
                                  </div>
                                  <pre
                                    className="mt-3 whitespace-pre-wrap rounded-2xl px-4 py-4 text-sm leading-relaxed"
                                    style={{
                                      backgroundColor: T.cardBg,
                                      color: T.textPrimary,
                                      fontFamily: 'inherit',
                                    }}
                                  >
                                    {pasteReadySummary}
                                  </pre>
                                </div>

                                <div className="rounded-2xl border p-5" style={{ borderColor: T.cardBorder, backgroundColor: T.raisedBg }}>
                                  <div className="flex items-center justify-between gap-3">
                                    <div>
                                      <p className="text-sm font-semibold" style={{ color: T.textPrimary }}>Teacher summary</p>
                                      <p className="mt-1 text-xs leading-relaxed" style={{ color: T.textMuted }}>
                                        Use this for a fuller interpretation. The paste-ready note above is the fastest version to grab.
                                      </p>
                                    </div>
                                    {!!score.feedback && score.feedback.trim().length > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => copyCard(`${sid}-feedback`, `${editableName} — Overall Feedback\n${score.feedback}`)}
                                        className="text-xs font-semibold"
                                        style={{ color: T.textAccent }}
                                      >
                                        {copiedCard[`${sid}-feedback`] ? 'Copied!' : 'Copy'}
                                      </button>
                                    )}
                                  </div>
                                  <p className="mt-3 text-sm leading-relaxed" style={{ color: T.textMuted }}>
                                    {!!score.feedback && score.feedback.trim().length > 0
                                      ? score.feedback
                                      : 'Use the review moments and issue cards below to confirm what the student said, what they likely meant, and where support is needed next.'}
                                  </p>
                                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                                    <div className="rounded-2xl px-4 py-4" style={{ backgroundColor: isDark ? 'rgba(239,68,68,0.08)' : '#FEF2F2' }}>
                                      <p className="text-[11px] font-semibold uppercase tracking-[0.16em]" style={{ color: T.textMuted }}>Needs support</p>
                                      <div className="mt-2 flex flex-wrap gap-2">
                                        {focusAreas.map(area => (
                                          <span key={`summary-focus-${area.label}`} className="rounded-full px-2.5 py-1 text-xs font-medium" style={{ backgroundColor: isDark ? 'rgba(15,23,42,0.35)' : '#FFFFFF', color: scoreColor(area.value) }}>
                                            {area.label} {area.value}
                                          </span>
                                        ))}
                                      </div>
                                    </div>
                                    <div className="rounded-2xl px-4 py-4" style={{ backgroundColor: isDark ? 'rgba(16,185,129,0.08)' : '#ECFDF5' }}>
                                      <p className="text-[11px] font-semibold uppercase tracking-[0.16em]" style={{ color: T.textMuted }}>Working better</p>
                                      <div className="mt-2 flex flex-wrap gap-2">
                                        {strengths.map(area => (
                                          <span key={`summary-strength-${area.label}`} className="rounded-full px-2.5 py-1 text-xs font-medium" style={{ backgroundColor: isDark ? 'rgba(15,23,42,0.35)' : '#FFFFFF', color: scoreColor(area.value) }}>
                                            {area.label} {area.value}
                                          </span>
                                        ))}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="mt-4 flex flex-wrap gap-2">
                                    <span className="rounded-full px-3 py-1.5 text-xs font-medium" style={{ backgroundColor: T.cardBg, color: T.textPrimary }}>
                                      {pronIssueSummaries.length} pronunciation pattern{pronIssueSummaries.length === 1 ? '' : 's'}
                                    </span>
                                    <span className="rounded-full px-3 py-1.5 text-xs font-medium" style={{ backgroundColor: T.cardBg, color: T.textPrimary }}>
                                      {grammarErrors.length} grammar flag{grammarErrors.length === 1 ? '' : 's'}
                                    </span>
                                    <span className="rounded-full px-3 py-1.5 text-xs font-medium" style={{ backgroundColor: T.cardBg, color: T.textPrimary }}>
                                      {reviewSegments.length} review moment{reviewSegments.length === 1 ? '' : 's'}
                                    </span>
                                  </div>
                                </div>

                                <div className="rounded-2xl border p-5" style={{ borderColor: T.cardBorder, backgroundColor: T.raisedBg }}>
                                  <div className="flex items-center justify-between gap-3">
                                    <div>
                                      <p className="text-sm font-semibold" style={{ color: T.textPrimary }}>Teacher review moments</p>
                                      <p className="mt-1 text-xs leading-relaxed" style={{ color: T.textMuted }}>
                                        These are the places where the transcript likely needs human judgment.
                                      </p>
                                    </div>
                                    <span className="text-xs font-semibold" style={{ color: T.textAccent }}>{reviewSegments.length}</span>
                                  </div>
                                  {reviewSegments.length > 0 ? (
                                    <div className="mt-4 space-y-2.5">
                                      {reviewSegments.slice(0, 4).map(({ t, segmentIndex }, idx) => (
                                        <button
                                          key={`${sid}-review-${segmentIndex}`}
                                          type="button"
                                          onClick={() => {
                                            setConversationCollapsed(false)
                                            scrollToBubbleForPhrase(t.spoken_text || t.text || '', sid, segmentIndex)
                                            playSegment(segmentIndex)
                                          }}
                                          className="w-full rounded-2xl border px-4 py-3 text-left transition-colors"
                                          style={{ borderColor: T.cardBorder, backgroundColor: T.cardBg }}
                                        >
                                          <div className="flex items-center justify-between gap-3">
                                            <span className="text-[11px] font-semibold uppercase tracking-[0.16em]" style={{ color: T.textMuted }}>
                                              Review moment {idx + 1}
                                            </span>
                                            <span className="text-[11px]" style={{ color: T.textMuted }}>
                                              {(t.offset_ms / 1000).toFixed(1)}s
                                            </span>
                                          </div>
                                          <p className="mt-2 text-sm font-medium leading-relaxed" style={{ color: T.textPrimary }}>
                                            {t.spoken_text?.trim() || t.text?.trim() || '[unclear]'}
                                          </p>
                                          {t.likely_intended_text && (
                                            <p className="mt-1 text-xs leading-relaxed" style={{ color: T.textMuted }}>
                                              <span className="font-semibold" style={{ color: isDark ? '#FCD34D' : '#92400E' }}>Likely meant:</span>{' '}
                                              {t.likely_intended_text}
                                            </p>
                                          )}
                                          {t.low_confidence_reason && (
                                            <p className="mt-1 text-xs leading-relaxed" style={{ color: T.textMuted }}>
                                              Flag: {t.low_confidence_reason}
                                            </p>
                                          )}
                                        </button>
                                      ))}
                                      {reviewSegments.length > 4 && (
                                        <p className="text-xs leading-relaxed" style={{ color: T.textMuted }}>
                                          {reviewSegments.length - 4} more review moment{reviewSegments.length - 4 === 1 ? '' : 's'} are available in the transcript on the right.
                                        </p>
                                      )}
                                    </div>
                                  ) : (
                                    <p className="mt-4 text-sm leading-relaxed" style={{ color: T.textMuted }}>
                                      No review moments were flagged for this student in the current transcript.
                                    </p>
                                  )}
                                </div>

                                <div className="rounded-2xl border p-5" style={{ borderColor: T.cardBorder, backgroundColor: T.raisedBg }}>
                                  <p className="text-sm font-semibold" style={{ color: T.textPrimary }}>Teaching focus</p>
                                  <p className="mt-1 text-xs leading-relaxed" style={{ color: T.textMuted }}>
                                    Quick coaching prompts based on the weakest score areas beyond raw pronunciation and grammar.
                                  </p>
                                  <div className="mt-4 grid gap-3 md:grid-cols-3">
                                    {coachingCategories.map(cat => {
                                      const copyKey = `${sid}-${cat.label}`
                                      const tip = categoryTip(cat.label, cat.value)
                                      return (
                                        <div key={cat.label} className="rounded-2xl border px-4 py-4" style={{ borderColor: T.cardBorder, backgroundColor: T.cardBg }}>
                                          <div className="flex items-center justify-between gap-3">
                                            <p className="text-sm font-semibold" style={{ color: T.textPrimary }}>{cat.label}</p>
                                            <button
                                              type="button"
                                              onClick={() => copyCard(copyKey, `${editableName} — ${cat.label}: ${cat.value}\nTip: ${tip}`)}
                                              className="text-[11px] font-semibold"
                                              style={{ color: T.textAccent }}
                                            >
                                              {copiedCard[copyKey] ? 'Copied!' : 'Copy'}
                                            </button>
                                          </div>
                                          <p className="mt-2 text-lg font-semibold" style={{ color: scoreColor(cat.value) }}>{cat.value}</p>
                                          <p className="mt-2 text-xs leading-relaxed" style={{ color: T.textMuted }}>{tip}</p>
                                        </div>
                                      )
                                    })}
                                  </div>
                                </div>
                              </div>

                              <div className="space-y-4">
                                <div className="rounded-2xl border p-5" style={{ borderColor: T.cardBorder, backgroundColor: T.raisedBg }}>
                                  <div className="flex items-center justify-between gap-3">
                                    <div>
                                      <div className="flex items-center gap-2">
                                        <p className="text-sm font-semibold" style={{ color: T.textPrimary }}>Pronunciation patterns</p>
                                        <span className="text-base font-semibold" style={{ color: scoreColor(Math.round(score.pron_score)) }}>{Math.round(score.pron_score)}</span>
                                      </div>
                                      <p className="mt-1 text-xs leading-relaxed" style={{ color: T.textMuted }}>
                                        Repeated pronunciation problems are grouped here so teachers can spot patterns instead of isolated mistakes.
                                      </p>
                                    </div>
                                    {pronIssueSummaries.length > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => copyCard(`${sid}-pron-all`, `${editableName} — Pronunciation: ${Math.round(score.pron_score)}\n${pronIssueSummaries.map(w => `"${w.display}" — ${w.errorType} (${Math.round(w.minAccuracy)}%) · ${w.count} occurrence${w.count === 1 ? '' : 's'}${w.note ? `\nNote: ${w.note}` : ''}`).join('\n')}`)}
                                        className="text-xs font-semibold"
                                        style={{ color: T.textAccent }}
                                      >
                                        {copiedCard[`${sid}-pron-all`] ? 'Copied!' : 'Copy all'}
                                      </button>
                                    )}
                                  </div>
                                  {pronIssueSummaries.length > 0 ? (
                                    <div className="mt-4 space-y-2.5">
                                      {pronIssueSummaries.slice(0, 6).map((word, wi) => (
                                        <div key={word.key} className="rounded-2xl border px-4 py-3" style={{ borderColor: T.cardBorder, backgroundColor: T.cardBg }}>
                                          <div className="flex items-start justify-between gap-3">
                                            <div className="min-w-0">
                                              <p className="text-sm font-semibold truncate" style={{ color: T.textPrimary }}>{word.display}</p>
                                              {word.note && (
                                                <p className="mt-1 text-xs leading-relaxed" style={{ color: T.textMuted }}>{word.note}</p>
                                              )}
                                            </div>
                                            <button
                                              type="button"
                                              onClick={() => copyCard(`${sid}-pron-${wi}`, `"${word.display}" — ${word.errorType} (${Math.round(word.minAccuracy)}%) · ${word.count} occurrence${word.count === 1 ? '' : 's'}${word.note ? `\nNote: ${word.note}` : ''}`)}
                                              className="text-[11px] font-semibold"
                                              style={{ color: T.textAccent }}
                                            >
                                              {copiedCard[`${sid}-pron-${wi}`] ? 'Copied!' : 'Copy'}
                                            </button>
                                          </div>
                                          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                                            <span className="rounded-full px-2.5 py-1" style={{ backgroundColor: T.raisedBg, color: T.textPrimary }}>{word.errorType}</span>
                                            <span className="rounded-full px-2.5 py-1" style={{ backgroundColor: T.raisedBg, color: T.textMuted }}>{word.count} occurrence{word.count === 1 ? '' : 's'}</span>
                                            <span className="rounded-full px-2.5 py-1 font-semibold" style={{ backgroundColor: T.raisedBg, color: scoreColor(word.minAccuracy) }}>
                                              {Math.round(word.minAccuracy)}%
                                            </span>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                    <p className="mt-4 text-sm leading-relaxed" style={{ color: T.textMuted }}>
                                      No repeated pronunciation patterns were grouped for this student.
                                    </p>
                                  )}
                                </div>

                                <div className="rounded-2xl border p-5" style={{ borderColor: T.cardBorder, backgroundColor: T.raisedBg }}>
                                  <div className="flex items-center justify-between gap-3">
                                    <div>
                                      <div className="flex items-center gap-2">
                                        <p className="text-sm font-semibold" style={{ color: T.textPrimary }}>Grammar signals</p>
                                        <span className="text-base font-semibold" style={{ color: scoreColor(Math.round(score.grammar_score)) }}>{Math.round(score.grammar_score)}</span>
                                      </div>
                                      <p className="mt-1 text-xs leading-relaxed" style={{ color: T.textMuted }}>
                                        These flags are tied to the observed student wording, so teachers can review grammar without invented sentences.
                                      </p>
                                    </div>
                                    {grammarErrors.length > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => copyCard(`${sid}-grammar-all`, `${editableName} — Grammar: ${Math.round(score.grammar_score)}\n${grammarErrors.map(e => `${e.error}\n❌ "${e.phrase}"${e.likely_intended ? `\nLikely meant: "${e.likely_intended}"` : ''}${e.correction ? `\n✅ "${e.correction}"` : ''}`).join('\n\n')}`)}
                                        className="text-xs font-semibold"
                                        style={{ color: T.textAccent }}
                                      >
                                        {copiedCard[`${sid}-grammar-all`] ? 'Copied!' : 'Copy all'}
                                      </button>
                                    )}
                                  </div>
                                  {grammarErrors.length > 0 ? (
                                    <div className="mt-4 space-y-2.5">
                                      {grammarErrors.slice(0, 6).map((err, ei) => (
                                        <div
                                          key={`${err.phrase}-${ei}`}
                                          className="cursor-pointer rounded-2xl border px-4 py-3 transition-colors hover:bg-orange-50 dark:hover:bg-orange-900/10"
                                          style={{ borderColor: T.cardBorder, backgroundColor: T.cardBg }}
                                          onClick={() => scrollToBubbleForPhrase(err.phrase, sid, err.segment_index ?? -1)}
                                          title="Jump to transcript"
                                        >
                                          <div className="flex items-start justify-between gap-3">
                                            <p className="text-[11px] font-semibold uppercase tracking-[0.16em]" style={{ color: T.textMuted }}>{err.error}</p>
                                            <button
                                              type="button"
                                              onClick={e => {
                                                e.stopPropagation()
                                                copyCard(`${sid}-grammar-${ei}`, `${err.error}\n❌ "${err.phrase}"${err.likely_intended ? `\nLikely meant: "${err.likely_intended}"` : ''}${err.correction ? `\n✅ "${err.correction}"` : ''}`)
                                              }}
                                              className="text-[11px] font-semibold"
                                              style={{ color: T.textAccent }}
                                            >
                                              {copiedCard[`${sid}-grammar-${ei}`] ? 'Copied!' : 'Copy'}
                                            </button>
                                          </div>
                                          <p className="mt-2 text-sm leading-relaxed" style={{ color: '#D97706' }}>
                                            <span className="underline decoration-wavy underline-offset-2" style={{ textDecorationColor: '#F59E0B' }}>{err.phrase}</span>
                                          </p>
                                          {err.likely_intended && (
                                            <p className="mt-1 text-xs leading-relaxed" style={{ color: T.textMuted }}>
                                              <span className="font-semibold" style={{ color: isDark ? '#FCD34D' : '#92400E' }}>Likely meant:</span>{' '}
                                              {err.likely_intended}
                                            </p>
                                          )}
                                          {err.correction && (
                                            <p className="mt-1 text-xs leading-relaxed" style={{ color: '#10B981' }}>
                                              Correct form: {err.correction}
                                            </p>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                    <p className="mt-4 text-sm leading-relaxed" style={{ color: T.textMuted }}>
                                      No grounded grammar signals were found for this student.
                                    </p>
                                  )}
                                </div>
                              </div>
                            </div>
                          )}
                        </section>
                      )
                    })}
                  </div>

                  {hasTranscripts && (
                    <section className="mt-5 overflow-hidden rounded-[28px] border xl:mt-0 xl:self-start" style={{ borderColor: T.cardBorder, backgroundColor: T.cardBg }}>
                      <div className="border-b px-5 py-4 md:px-6 xl:sticky xl:top-0" style={{ borderColor: T.cardBorder, backgroundColor: T.cardBg, zIndex: 1 }}>
                        <div className="flex flex-col gap-3">
                          <div>
                            <p className="text-sm font-semibold" style={{ color: T.textPrimary }}>Transcript evidence</p>
                            <p className="mt-1 text-xs leading-relaxed" style={{ color: T.textMuted }}>
                              Use the review moments on the left to jump here. The transcript stays literal, and “Likely meant” remains secondary evidence.
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              onClick={() => setAutoScroll(v => !v)}
                              title={autoScroll ? 'Disable auto-scroll' : 'Enable auto-scroll'}
                              className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs transition"
                              style={{
                                color: autoScroll ? T.textAccent : T.textMuted,
                                background: autoScroll ? (isDark ? 'rgba(167,139,250,0.1)' : 'rgba(58,107,74,0.08)') : T.raisedBg,
                              }}
                            >
                              <svg className="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                              </svg>
                              Auto-scroll
                            </button>
                            <button
                              type="button"
                              onClick={() => setConversationCollapsed(v => !v)}
                              className="rounded-xl px-3 py-2 text-xs font-semibold"
                              style={{ backgroundColor: T.raisedBg, color: T.textPrimary }}
                            >
                              {conversationCollapsed ? 'Show transcript' : 'Hide transcript'}
                            </button>
                          </div>
                        </div>
                      </div>

                      {!conversationCollapsed && (
                        <div className="max-h-[820px] overflow-y-auto px-4 py-4 md:px-6 xl:max-h-[calc(100vh-8rem)]">
                          <div className="space-y-3">
                            {detail.transcripts?.map((t, i) => (
                              <div
                                key={i}
                                ref={el => { bubbleRefs.current[i] = el }}
                                style={{
                                  borderRadius: '0.75rem',
                                  transition: 'background-color 0.2s',
                                  backgroundColor: i === activeSegmentIdx
                                    ? (isDark ? 'rgba(167,139,250,0.08)' : 'rgba(58,107,74,0.06)')
                                    : 'transparent',
                                }}
                              >
                                <TranscriptBubble
                                  t={t}
                                  segmentIndex={i}
                                  speakerName={speakerLabel(t.speaker_id, detail.speaker_names)}
                                  speakerIndex={speakerIndexMap[t.speaker_id] ?? 0}
                                  score={scoreMap[t.speaker_id]}
                                  isDark={isDark}
                                  onPlaySegment={(idx) => playSegment(idx)}
                                  isPlaying={activeSegmentIdx === i && fullAudioState === 'playing'}
                                  isLoading={snippetLoadingIdx === i}
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </section>
                  )}
                </div>
              </section>
            )}

            {hasTranscripts && !hasScores && (
              <section className="overflow-hidden rounded-[28px] border" style={{ borderColor: T.cardBorder, backgroundColor: T.cardBg }}>
                <div className="border-b px-5 py-4 md:px-6" style={{ borderColor: T.cardBorder }}>
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                      <p className="text-sm font-semibold" style={{ color: T.textPrimary }}>Transcript evidence</p>
                      <p className="mt-1 text-xs leading-relaxed" style={{ color: T.textMuted }}>
                        Use the review moments above to jump here. The transcript stays literal, and “Likely meant” remains secondary evidence.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => setAutoScroll(v => !v)}
                        title={autoScroll ? 'Disable auto-scroll' : 'Enable auto-scroll'}
                        className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs transition"
                        style={{
                          color: autoScroll ? T.textAccent : T.textMuted,
                          background: autoScroll ? (isDark ? 'rgba(167,139,250,0.1)' : 'rgba(58,107,74,0.08)') : T.raisedBg,
                        }}
                      >
                        <svg className="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                        </svg>
                        Auto-scroll
                      </button>
                      <button
                        type="button"
                        onClick={() => setConversationCollapsed(v => !v)}
                        className="rounded-xl px-3 py-2 text-xs font-semibold"
                        style={{ backgroundColor: T.raisedBg, color: T.textPrimary }}
                      >
                        {conversationCollapsed ? 'Show transcript' : 'Hide transcript'}
                      </button>
                    </div>
                  </div>
                </div>

                {!conversationCollapsed && (
                  <div className="max-h-[820px] overflow-y-auto px-4 py-4 md:px-6">
                    <div className="space-y-3">
                      {detail.transcripts?.map((t, i) => (
                        <div
                          key={i}
                          ref={el => { bubbleRefs.current[i] = el }}
                          style={{
                            borderRadius: '0.75rem',
                            transition: 'background-color 0.2s',
                            backgroundColor: i === activeSegmentIdx
                              ? (isDark ? 'rgba(167,139,250,0.08)' : 'rgba(58,107,74,0.06)')
                              : 'transparent',
                          }}
                        >
                          <TranscriptBubble
                            t={t}
                            segmentIndex={i}
                            speakerName={speakerLabel(t.speaker_id, detail.speaker_names)}
                            speakerIndex={speakerIndexMap[t.speaker_id] ?? 0}
                            score={scoreMap[t.speaker_id]}
                            isDark={isDark}
                            onPlaySegment={(idx) => playSegment(idx)}
                            isPlaying={activeSegmentIdx === i && fullAudioState === 'playing'}
                            isLoading={snippetLoadingIdx === i}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
    )
  }

  return (
    <>
      {selectedId ? renderDetail() : renderList()}

      {/* ── Speaker Tagging Modal ─────────────────────────────────────────────── */}
      {showTagging && detail && (() => {
        const speakers = detail.transcripts ? uniqueSpeakers(detail.transcripts) : []
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            style={{ backgroundColor: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)' }}
          >
            <div
              className="w-full max-w-md rounded-2xl border shadow-xl overflow-hidden"
              style={{ borderColor: T.cardBorder, backgroundColor: T.cardBg }}
            >
              {/* Header */}
              <div className="px-6 py-5 border-b" style={{ borderColor: T.cardBorder }}>
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold" style={{ color: T.textPrimary }}>Tag students</h2>
                    <p className="text-xs mt-0.5" style={{ color: T.textMuted }}>
                      We detected {speakers.length} speaker{speakers.length !== 1 ? 's' : ''}. Play each snippet and tag the speakers manually.
                    </p>
                  </div>
                  <button
                    onClick={() => setShowTagging(false)}
                    className="p-1.5 rounded-lg"
                    style={{ color: T.textMuted }}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
                  </button>
                </div>
              </div>

              {/* Speaker rows */}
              {taggingLoading ? (
                <div className="flex flex-col items-center justify-center py-12 gap-3">
                  <svg className="animate-spin" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ color: T.textMuted }}><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
                  <p className="text-xs" style={{ color: T.textMuted }}>Loading audio snippets…</p>
                </div>
              ) : (
              <div>
                {speakers.map((sid, i) => {
                  const palette = SPEAKER_PALETTE[i % SPEAKER_PALETTE.length]
                  const suggested = taggingNames[sid] ?? ''
                  const isPlaying = snippetPlaying === sid
                  return (
                    <div
                      key={sid}
                      className="flex items-center gap-3 px-5 py-4 border-b last:border-b-0"
                      style={{ borderColor: T.cardBorder }}
                    >
                      {/* Avatar */}
                      <div
                        className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0"
                        style={{ backgroundColor: palette.avatarBg, color: palette.avatarText }}
                      >
                        {suggested ? suggested.charAt(0).toUpperCase() : (i + 1).toString()}
                      </div>

                      {/* Play snippet */}
                      <button
                        onClick={() => playSnippet(sid)}
                        disabled={!!snippetLoading || !!snippetPlaying}
                        title="Play audio snippet"
                        className="flex items-center justify-center w-8 h-8 rounded-full border flex-shrink-0 transition-colors"
                        style={{
                          borderColor: T.cardBorder,
                          color: (snippetLoading === sid || isPlaying) ? palette.avatarText : T.textMuted,
                          backgroundColor: (snippetLoading === sid || isPlaying) ? palette.avatarBg : 'transparent',
                        }}
                      >
                        {snippetLoading === sid
                          ? <svg className="animate-spin" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
                          : isPlaying
                            ? <svg className="animate-pulse" width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
                            : <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><polygon points="5,3 19,12 5,21"/></svg>
                        }
                      </button>

                      {/* Name input with clear button */}
                      <div className="flex-1 flex items-center gap-1 min-w-0">
                        <input
                          type="text"
                          value={suggested}
                          placeholder={`Student ${i + 1} name…`}
                          onChange={e => setTaggingNames(prev => ({ ...prev, [sid]: e.target.value }))}
                          className="flex-1 text-sm rounded-lg px-3 py-2 border outline-none min-w-0"
                          style={{
                            borderColor: T.cardBorder,
                            backgroundColor: isDark ? '#1a1a2e' : '#F9FAFB',
                            color: T.textPrimary,
                          }}
                        />
                        {suggested && (
                          <button
                            type="button"
                            onClick={() => setTaggingNames(prev => ({ ...prev, [sid]: '' }))}
                            className="flex-shrink-0 p-1 rounded-full transition-opacity hover:opacity-70"
                            title="Clear name"
                            style={{ color: T.textMuted }}
                          >
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M18 6L6 18M6 6l12 12"/></svg>
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
              )}

              {/* Footer actions */}
              <div className="px-5 py-4 flex items-center justify-between gap-3 border-t" style={{ borderColor: T.cardBorder }}>
                <button
                  onClick={() => { if (detail) markExamTagged(detail.id); setShowTagging(false) }}
                  className="text-sm px-4 py-2 rounded-xl border"
                  style={{ borderColor: T.cardBorder, color: T.textMuted }}
                >
                  Skip for now
                </button>
                <button
                  onClick={confirmTagging}
                  disabled={savingNames}
                  className="text-sm font-semibold px-5 py-2 rounded-xl"
                  style={{ backgroundColor: T.textAccent, color: '#fff', opacity: savingNames ? 0.6 : 1 }}
                >
                  {savingNames ? 'Saving…' : 'Confirm names →'}
                </button>
              </div>
            </div>
          </div>
        )
      })()}
    </>
  )
}
