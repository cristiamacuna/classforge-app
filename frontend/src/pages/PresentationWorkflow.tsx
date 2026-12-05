import { useState, useRef, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useAuth } from '@clerk/react'
import { api } from '../lib/api'
import { RevealPresentation } from '../components/RevealPresentation'
import {
  PRESET_PALETTES,
  generateRandomPalette,
  type ColorPalette,
  type FormInputs,
  type SlidePlan,
  type SlidePlanItem,
  type Presentation,
  type UploadedFile,
} from '../types/presentation'
import { useTheme } from '../contexts/ThemeContext'

// ── Constants ─────────────────────────────────────────────────────────────────

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']
const MAX_IMAGES = 10

const DURATION_OPTIONS = [
  { label: '30m', minutes: 30,  slides: 6  },
  { label: '45m', minutes: 45,  slides: 8  },
  { label: '60m', minutes: 60,  slides: 10 },
  { label: '90m', minutes: 90,  slides: 15 },
  { label: '2h',  minutes: 120, slides: 20 },
]

type SourceMode = 'none' | 'paste' | 'upload'

const SLIDE_TYPE_META: Record<string, { label: string; color: string; bg: string }> = {
  title:      { label: 'Title',    color: 'text-[#0C2F2F]',  bg: 'bg-[#0C2F2F]/10' },
  objectives: { label: 'Goals',    color: 'text-cyan-700',   bg: 'bg-cyan-100' },
  warmup:     { label: 'Warm-up',  color: 'text-green-700',  bg: 'bg-green-100' },
  vocabulary: { label: 'Vocab',    color: 'text-green-700',  bg: 'bg-green-100' },
  grammar:    { label: 'Grammar',  color: 'text-purple-700', bg: 'bg-purple-100' },
  examples:   { label: 'Examples', color: 'text-blue-700',   bg: 'bg-blue-100' },
  practice:   { label: 'Practice', color: 'text-amber-700',  bg: 'bg-amber-100' },
  activity:   { label: 'Activity', color: 'text-amber-700',  bg: 'bg-amber-100' },
  wrapup:     { label: 'Wrap-up',  color: 'text-slate-600',  bg: 'bg-slate-100' },
}

const ADD_SLIDE_TYPES = ['vocabulary', 'grammar', 'examples', 'practice', 'activity', 'objectives', 'warmup', 'wrapup']

// ── Helpers ───────────────────────────────────────────────────────────────────

function uid() { return Math.random().toString(36).slice(2) }

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.readAsDataURL(file)
    reader.onload  = () => resolve((reader.result as string).split(',')[1])
    reader.onerror = reject
  })
}

function formatBytes(bytes: number) {
  if (bytes < 1024)    return `${bytes} B`
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1048576).toFixed(1)} MB`
}

function isPDF(file: File) {
  return file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf'
}

// ── Sub-components ────────────────────────────────────────────────────────────

function Spinner({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={`animate-spin ${className}`} fill="none" viewBox="0 0 24 24">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  )
}

function TypeBadge({ type }: { type: string }) {
  const { isDark } = useTheme()
  const T = {
    pageBg: isDark ? '#0F0F1A' : '#FAF6F1',
    cardBg: isDark ? '#1A1A2E' : '#FFFFFF',
    panelBg: isDark ? '#1A1A2E' : '#FAF6F1',
    border: isDark ? '#2D2D42' : '#E5DDD4',
    text: isDark ? '#E8E6F0' : '#1A1412',
    textMuted: isDark ? '#9B99B0' : '#6B5E54',
    textFaint: isDark ? '#6B6B80' : '#9C8E82',
    inputBg: isDark ? '#252538' : '#FFFFFF',
    hoverBg: isDark ? '#252538' : '#FAF6F1',
    raisedBg: isDark ? '#252538' : '#FAF6F1',
  }
  const m = SLIDE_TYPE_META[type] ?? { label: type }
  const badgeStyle = {
    color: m.color ? undefined : T.textMuted,
    background: m.bg ? undefined : T.panelBg,
  }
  return (
    <span
      className={`text-xs font-semibold px-2 py-0.5 rounded-full shrink-0 ${m.color ?? ''} ${m.bg ?? ''}`}
      style={badgeStyle}
    >
      {m.label}
    </span>
  )
}

function SlideTypeBadge({ slide, index }: { slide: Presentation['slides'][0]; index: number }) {
  const { isDark } = useTheme()
  const T = {
    pageBg: isDark ? '#0F0F1A' : '#FAF6F1',
    cardBg: isDark ? '#1A1A2E' : '#FFFFFF',
    panelBg: isDark ? '#1A1A2E' : '#FAF6F1',
    border: isDark ? '#2D2D42' : '#E5DDD4',
    text: isDark ? '#E8E6F0' : '#1A1412',
    textMuted: isDark ? '#9B99B0' : '#6B5E54',
    textFaint: isDark ? '#6B6B80' : '#9C8E82',
    inputBg: isDark ? '#252538' : '#FFFFFF',
    hoverBg: isDark ? '#252538' : '#FAF6F1',
    raisedBg: isDark ? '#252538' : '#FAF6F1',
  }
  let label = 'Content'
  let cls   = ''
  let badgeStyle: Record<string, string> = { color: T.textMuted, background: T.panelBg }

  if (index === 0) {
    label = 'Title'
    cls = 'text-[#0C2F2F] bg-[#0C2F2F]/10'
  } else if ((slide.vocabulary?.length ?? 0) > 0) {
    label = 'Vocab'
    cls = 'text-green-700 bg-green-100'
  } else if (slide.note && !slide.examples?.length) {
    label = 'Grammar'
    cls = 'text-purple-700 bg-purple-100'
  } else if (slide.examples?.length) {
    label = 'Examples'
    cls = 'text-blue-700 bg-blue-100'
  } else if (slide.exercise?.length) {
    label = 'Practice'
    cls = 'text-amber-700 bg-amber-100'
  } else if (slide.subtitle?.toLowerCase().includes('object')) {
    label = 'Goals'
    cls = 'text-cyan-700 bg-cyan-100'
  }

  if (cls) badgeStyle = {}

  return (
    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full shrink-0 ${cls}`} style={badgeStyle}>
      {label}
    </span>
  )
}

function ThumbRating({ value, onChange }: { value: boolean | null; onChange: (v: boolean) => void }) {
  return (
    <div className="flex gap-4 justify-center">
      <button
        onClick={() => onChange(true)}
        className={`text-4xl transition-all hover:scale-125 select-none ${value === true ? 'opacity-100 scale-110' : 'opacity-40 hover:opacity-80'}`}
        title="Liked it"
      >👍</button>
      <button
        onClick={() => onChange(false)}
        className={`text-4xl transition-all hover:scale-125 select-none ${value === false ? 'opacity-100 scale-110' : 'opacity-40 hover:opacity-80'}`}
        title="Didn't like it"
      >👎</button>
    </div>
  )
}

function FileRow({ file, onRemove, onTextChange }: {
  file: UploadedFile
  onRemove: (id: string) => void
  onTextChange: (id: string, text: string) => void
}) {
  const { isDark } = useTheme()
  const T = {
    pageBg:    isDark ? '#0F0F1A' : '#FAF6F1',
    cardBg:    isDark ? '#1A1A2E' : '#FFFFFF',
    panelBg:   isDark ? '#1A1A2E' : '#FAF6F1',
    border:    isDark ? '#2D2D42' : '#E5DDD4',
    text:      isDark ? '#E8E6F0' : '#1A1412',
    textMuted: isDark ? '#9B99B0' : '#6B5E54',
    textFaint: isDark ? '#6B6B80' : '#9C8E82',
    inputBg:   isDark ? '#252538' : '#FFFFFF',
    hoverBg:   isDark ? '#252538' : '#FAF6F1',
    raisedBg:  isDark ? '#252538' : '#FAF6F1',
  }
  const [expanded, setExpanded] = useState(false)

  return (
    <div className={`rounded-xl border overflow-hidden ${
      file.status === 'error' ? 'border-red-200 bg-red-50' : 'border-[#E5DDD4] bg-white'
    }`}>
      <div className="flex items-center gap-3 px-3 py-2.5">
        <div className="text-lg shrink-0">{file.fileType === 'pdf' ? '📄' : '🖼️'}</div>
        {file.fileType === 'image' && file.preview && (
          <img src={file.preview} alt="" className="w-10 h-7 object-cover rounded shrink-0" />
        )}
        <div className="flex-1 min-w-0">
          <p className="text-sm truncate" style={{ color: T.text }}>{file.name}</p>
          <p className="text-xs" style={{ color: T.textFaint }}>{formatBytes(file.size)}</p>
        </div>
        <div className="shrink-0 flex items-center gap-2">
          {file.status === 'extracting' && <Spinner className="h-4 w-4 text-[#D4943A]" />}
          {file.status === 'done' && file.fileType === 'pdf' && (
            <button onClick={() => setExpanded(e => !e)}
              className="text-xs text-[#D4943A] hover:text-[#D4943A]/80 transition">
              {expanded ? 'Hide text' : 'Edit text'}
            </button>
          )}
          {file.status === 'done' && <span className="text-green-400 text-sm">✓</span>}
          {file.status === 'error' && <span className="text-red-400 text-xs">{file.error || 'Error'}</span>}
          <button onClick={() => onRemove(file.id)} className="hover: transition ml-1" style={{ color: T.textFaint }}>
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>
      {file.fileType === 'pdf' && file.status === 'done' && expanded && (
        <div className="border-t px-3 pb-3 pt-2" style={{ borderColor: T.border }}>
          <p className="text-xs mb-1" style={{ color: T.textFaint }}>Extracted text — edit or trim before generating:</p>
          <textarea
            value={file.text || ''}
            onChange={e => onTextChange(file.id, e.target.value)}
            rows={5}
            className="w-full border rounded-lg px-3 py-2 text-xs 
 font-mono resize-none focus:outline-none focus:border-[#D4943A] transition" style={{ background: T.cardBg, borderColor: T.border, color: T.text }}
          />
        </div>
      )}
    </div>
  )
}

function DropZone({ onFiles, imageCount }: { onFiles: (files: File[]) => void; imageCount: number }) {
  const { isDark } = useTheme()
  const T = {
    pageBg:    isDark ? '#0F0F1A' : '#FAF6F1',
    cardBg:    isDark ? '#1A1A2E' : '#FFFFFF',
    panelBg:   isDark ? '#1A1A2E' : '#FAF6F1',
    border:    isDark ? '#2D2D42' : '#E5DDD4',
    text:      isDark ? '#E8E6F0' : '#1A1412',
    textMuted: isDark ? '#9B99B0' : '#6B5E54',
    textFaint: isDark ? '#6B6B80' : '#9C8E82',
    inputBg:   isDark ? '#252538' : '#FFFFFF',
    hoverBg:   isDark ? '#252538' : '#FAF6F1',
    raisedBg:  isDark ? '#252538' : '#FAF6F1',
  }
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const atLimit = imageCount >= MAX_IMAGES

  return (
    <div
      onDragOver={e => { e.preventDefault(); if (!atLimit) setDragging(true) }}
      onDragLeave={() => setDragging(false)}
      onDrop={e => { e.preventDefault(); setDragging(false); if (!atLimit) onFiles(Array.from(e.dataTransfer.files)) }}
      onClick={() => !atLimit && inputRef.current?.click()}
      className={`border-2 border-dashed rounded-xl py-5 px-4 text-center transition ${
        atLimit   ? 'border-[#E5DDD4] opacity-40 cursor-not-allowed'
        : dragging ? 'border-[#D4943A] bg-[#D4943A]/10 cursor-copy'
        : 'border-[#E5DDD4] hover:border-[#9C8E82] hover:bg-[#FAF6F1] cursor-pointer'
      }`}
    >
      <input ref={inputRef} type="file" multiple
        accept=".pdf,image/jpeg,image/png,image/webp" className="hidden"
        onChange={e => { const f = Array.from(e.target.files || []); if (f.length) onFiles(f); e.target.value = '' }}
      />
      <p className="text-2xl mb-1">📂</p>
      <p className="text-sm font-medium" style={{ color: T.textMuted }}>
        {atLimit ? `Max ${MAX_IMAGES} images reached` : 'Drop files here or click to browse'}
      </p>
      <p className="text-xs mt-0.5" style={{ color: T.textFaint }}>PDF · JPG · PNG · WEBP — max 10 MB each</p>
    </div>
  )
}

function PaletteSelector({ palette, onChange }: { palette: ColorPalette; onChange: (p: ColorPalette) => void }) {
  const { isDark } = useTheme()
  const T = {
    pageBg:    isDark ? '#0F0F1A' : '#FAF6F1',
    cardBg:    isDark ? '#1A1A2E' : '#FFFFFF',
    panelBg:   isDark ? '#1A1A2E' : '#FAF6F1',
    border:    isDark ? '#2D2D42' : '#E5DDD4',
    text:      isDark ? '#E8E6F0' : '#1A1412',
    textMuted: isDark ? '#9B99B0' : '#6B5E54',
    textFaint: isDark ? '#6B6B80' : '#9C8E82',
    inputBg:   isDark ? '#252538' : '#FFFFFF',
    hoverBg:   isDark ? '#252538' : '#FAF6F1',
    raisedBg:  isDark ? '#252538' : '#FAF6F1',
  }
  return (
    <div>
      <label className="block text-sm font-medium mb-2" style={{ color: T.text }}>Color Palette</label>
      <div className="flex items-center gap-2">
        <div className="flex gap-2 flex-1 overflow-x-auto p-0.5">
          {PRESET_PALETTES.map(p => {
            const selected = p.name === palette.name
            return (
              <button key={p.name} onClick={() => onChange(p)} title={p.name}
                className={`flex flex-col items-center gap-1.5 shrink-0 rounded-xl px-2.5 py-2 transition ${
                  selected ? 'bg-[#FAF6F1] ring-2 ring-[#D4943A]/40' : 'bg-[#FAF6F1] hover:bg-[#E5DDD4]/60'
                }`}>
                <div className="flex gap-0.5">
                  {[p.accent1, p.accent2, p.accent3].map((c, i) => (
                    <div key={i} className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: `#${c}` }} />
                  ))}
                </div>
                <span className="text-[10px] leading-none" style={{ color: T.textFaint }}>{p.name}</span>
              </button>
            )
          })}
        </div>
        <button onClick={() => onChange(generateRandomPalette())} title="Generate random palette"
          className="shrink-0 flex flex-col items-center gap-1.5 hover: border 
 rounded-xl px-2.5 py-2 transition" style={{ background: T.cardBg, borderColor: T.border }}>
          <span className="text-base leading-none">✨</span>
          <span className="text-[10px] leading-none" style={{ color: T.textMuted }}>Random</span>
        </button>
      </div>
      <div className="mt-2 h-1.5 rounded-full overflow-hidden flex">
        {[palette.accent1, palette.accent2, palette.accent3, palette.ruleText, palette.textBody, palette.cardBg, palette.slideBg].map((c, i) => (
          <div key={i} className="flex-1" style={{ backgroundColor: `#${c}` }} />
        ))}
      </div>
    </div>
  )
}

// ── Step 1: Form View ─────────────────────────────────────────────────────────

function FormView({
  classId,
  defaultLevel,
  defaultTopic,
  onAnalyzed,
}: {
  classId: string
  defaultLevel: string
  defaultTopic: string
  onAnalyzed: (inputs: FormInputs, plan: SlidePlan) => void
}) {
  const { isDark } = useTheme()
  const T = {
    pageBg:    isDark ? '#0F0F1A' : '#FAF6F1',
    cardBg:    isDark ? '#1A1A2E' : '#FFFFFF',
    panelBg:   isDark ? '#1A1A2E' : '#FAF6F1',
    border:    isDark ? '#2D2D42' : '#E5DDD4',
    text:      isDark ? '#E8E6F0' : '#1A1412',
    textMuted: isDark ? '#9B99B0' : '#6B5E54',
    textFaint: isDark ? '#6B6B80' : '#9C8E82',
    inputBg:   isDark ? '#252538' : '#FFFFFF',
    hoverBg:   isDark ? '#252538' : '#FAF6F1',
    raisedBg:  isDark ? '#252538' : '#FAF6F1',
  }
  const { getToken } = useAuth()
  const navigate = useNavigate()

  const [topic, setTopic]                 = useState(defaultTopic)
  const [level, setLevel]                 = useState(defaultLevel || 'B1')
  const [classDuration, setClassDuration] = useState(60)
  const numSlides = DURATION_OPTIONS.find(d => d.minutes === classDuration)?.slides ?? 10
  const [description, setDescription]     = useState('')
  const [sourceMode, setSourceMode]       = useState<SourceMode>('none')
  const [lessonText, setLessonText]       = useState('')
  const [files, setFiles]                 = useState<UploadedFile[]>([])
  const [palette, setPalette]             = useState<ColorPalette>(PRESET_PALETTES[0])
  const [useImageBg, setUseImageBg]       = useState(true)
  const [styleOpen, setStyleOpen]         = useState(false)
  const [loading, setLoading]             = useState(false)
  const [contentGenerating, setContentGenerating] = useState(false)
  const [error, setError]                 = useState('')

  const handleModeChange = (m: SourceMode) => {
    setSourceMode(m)
    if (m !== 'upload') setFiles([])
    if (m !== 'paste')  setLessonText('')
  }

  const handleRemoveFile = (id: string) => {
    setFiles(prev => {
      const removed = prev.find(f => f.id === id)
      if (removed?.preview) URL.revokeObjectURL(removed.preview)
      return prev.filter(f => f.id !== id)
    })
  }

  const handleFileTextChange = (id: string, text: string) =>
    setFiles(prev => prev.map(f => f.id === id ? { ...f, text } : f))

  const handleAddFiles = async (rawFiles: File[]) => {
    const imageCount = files.filter(f => f.fileType === 'image').length
    let imageSlots   = MAX_IMAGES - imageCount

    for (const raw of rawFiles) {
      const isImage = !isPDF(raw)
      if (isImage && imageSlots <= 0) continue

      const entry: UploadedFile = {
        id: uid(), name: raw.name, size: raw.size,
        fileType: isPDF(raw) ? 'pdf' : 'image',
        status: 'extracting',
      }
      setFiles(prev => [...prev, entry])

      if (isPDF(raw)) {
        try {
          const token = await getToken()
          const { text } = await api.presentations.extractPdf(token!, raw)
          setFiles(prev => prev.map(f => f.id === entry.id ? { ...f, status: 'done', text } : f))
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'Extraction failed'
          setFiles(prev => prev.map(f => f.id === entry.id ? { ...f, status: 'error', error: msg } : f))
        }
      } else {
        imageSlots--
        try {
          const base64  = await fileToBase64(raw)
          const preview = URL.createObjectURL(raw)
          setFiles(prev => prev.map(f =>
            f.id === entry.id ? { ...f, status: 'done', base64, mime: raw.type || 'image/jpeg', preview } : f,
          ))
        } catch {
          setFiles(prev => prev.map(f => f.id === entry.id ? { ...f, status: 'error', error: 'Failed to read file' } : f))
        }
      }
    }
  }

  const isProcessing = files.some(f => f.status === 'extracting')

  const buildInputs = (): FormInputs => {
    const allText = [
      sourceMode === 'paste' ? lessonText : '',
      ...files.filter(f => f.fileType === 'pdf' && f.status === 'done' && f.text).map(f => f.text!),
    ].filter(Boolean).join('\n\n---\n\n')

    const lessonImages = files
      .filter(f => f.fileType === 'image' && f.status === 'done' && f.base64)
      .map(f => ({ base64: f.base64!, mime: f.mime || 'image/jpeg' }))

    return { topic: topic.trim(), level, numSlides, description, lessonText: allText, lessonImages, palette, useImageBg }
  }

  const handleGenerateContent = async () => {
    if (!topic.trim() || contentGenerating) return
    setContentGenerating(true)
    setError('')
    try {
      const token = await getToken()
      const { lessonText: generated } = await api.presentations.generateContent(
        token!, classId, topic.trim(), level, description,
      )
      handleModeChange('paste')
      setLessonText(generated)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to generate content')
    } finally {
      setContentGenerating(false)
    }
  }

  const analyze = async () => {
    if (!topic.trim() || isProcessing) return
    setLoading(true)
    setError('')
    try {
      const inputs = buildInputs()
      const token  = await getToken()
      const plan   = await api.presentations.analyze(token!, {
        class_id:      classId,
        topic:         inputs.topic,
        level:         inputs.level,
        num_slides:    inputs.numSlides,
        description:   inputs.description,
        lesson_text:   inputs.lessonText,
        lesson_images: inputs.lessonImages,
      }) as SlidePlan
      onAnalyzed(inputs, plan)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  const sourceTabs: { id: SourceMode; label: string; icon: string }[] = [
    { id: 'none',   label: 'Topic only',   icon: '✦' },
    { id: 'paste',  label: 'Paste lesson', icon: '📋' },
    { id: 'upload', label: 'Upload files', icon: '📁' },
  ]
  const imageCount = files.filter(f => f.fileType === 'image').length

  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:p-8" style={{ background: T.panelBg }}>
      <div className="w-full max-w-lg mx-auto">

        {/* Back link */}
        <button onClick={() => navigate(`/classes/${classId}`)}
          className="flex items-center gap-1.5 hover: text-sm mb-6 transition" style={{ color: T.textFaint }}>
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          Back to class
        </button>

        {/* Header */}
        <div className="mb-6 sm:mb-8 text-center">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[#D4943A] mb-4">
            <svg className="w-7 h-7 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z" />
            </svg>
          </div>
          <h1 className="text-3xl font-bold font-['DM_Serif_Display'] mb-2" style={{ color: T.text }}>Presentation Generator</h1>
          <p className="" style={{ color: T.textMuted }}>AI-powered slides for your class</p>
        </div>

        <div className="rounded-2xl p-7 space-y-5 border shadow-sm" style={{ background: T.cardBg, borderColor: T.border }}>

          {/* Topic */}
          <div>
            <label className="block text-sm font-medium mb-2" style={{ color: T.text }}>
              Topic <span className="text-red-400">*</span>
            </label>
            <input type="text" value={topic} onChange={e => setTopic(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && analyze()}
              placeholder="e.g. Present Perfect, Travel Vocabulary, Modal Verbs…"
              className="w-full border rounded-xl px-4 py-3 
 placeholder-[#9C8E82] focus:outline-none focus:border-[#D4943A] transition" style={{ background: T.cardBg, borderColor: T.border, color: T.text }} />
          </div>

          {/* Level + Duration */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-2" style={{ color: T.text }}>Level</label>
              <div className="grid grid-cols-3 gap-1.5">
                {LEVELS.map(l => (
                  <button key={l} onClick={() => setLevel(l)}
                    className={`py-2 rounded-lg text-sm font-semibold transition ${
                      level === l
                        ? 'bg-[#D4943A] text-white'
                        : 'hover:bg-[#FAF6F1] border'
                    }`}
                    style={level === l ? undefined : { background: T.cardBg, borderColor: T.border, color: T.textMuted }}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium mb-2" style={{ color: T.text }}>
                Class Duration
                <span className="ml-1.5 text-[#D4943A] font-normal">→ {numSlides} slides</span>
              </label>
              <div className="grid grid-cols-5 gap-1">
                {DURATION_OPTIONS.map(d => (
                  <button key={d.minutes} onClick={() => setClassDuration(d.minutes)}
                    className={`py-2 rounded-lg text-sm font-semibold transition ${
                      classDuration === d.minutes
                        ? 'bg-[#D4943A] text-white'
                        : 'hover:bg-[#FAF6F1] border'
                    }`}
                    style={classDuration === d.minutes ? undefined : { background: T.cardBg, borderColor: T.border, color: T.textMuted }}>
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Style — collapsible */}
          <div className="border rounded-xl overflow-hidden" style={{ borderColor: T.border }}>
            <button onClick={() => setStyleOpen(o => !o)}
              className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium hover: transition" style={{ background: T.panelBg, color: T.text }}>
              <span className="flex items-center gap-2">
                <svg className="w-4 h-4" style={{ color: T.textFaint }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                    d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                Style
                <span className="text-xs font-normal" style={{ color: T.textFaint }}>
                  {palette.name} · {useImageBg ? 'Photo bg' : 'Solid color'}
                </span>
              </span>
              <svg className={`w-4 h-4 text-[#9C8E82] transition-transform ${styleOpen ? 'rotate-180' : ''}`}
                fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>
            {styleOpen && (
              <div className="px-4 pb-4 pt-1 space-y-4 border-t" style={{ borderColor: T.border }}>
                <PaletteSelector palette={palette} onChange={setPalette} />
                <div>
                  <label className="block text-sm font-medium mb-2" style={{ color: T.text }}>Slide Background</label>
                  <div className="grid grid-cols-2 gap-2">
                    {([true, false] as const).map(img => (
                      <button key={String(img)} onClick={() => setUseImageBg(img)}
                        className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm font-medium border transition ${
                          useImageBg === img
                            ? 'bg-[#D4943A] border-[#D4943A] text-white'
                            : 'bg-white border-[#E5DDD4] text-[#6B5E54] hover:bg-[#FAF6F1] hover:text-[#1A1412]'
                        }`}>
                        {img ? (
                          <>
                            <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                                d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                            </svg>
                            Photo backgrounds
                          </>
                        ) : (
                          <>
                            <svg className="w-4 h-4 shrink-0" fill="currentColor" viewBox="0 0 24 24">
                              <rect x="3" y="3" width="18" height="18" rx="3" />
                            </svg>
                            Solid color only
                          </>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Lesson source tabs */}
          <div>
            <label className="block text-sm font-medium mb-2" style={{ color: T.text }}>Lesson Source</label>
            <div className="flex rounded-xl overflow-hidden border mb-3" style={{ borderColor: T.border }}>
              {sourceTabs.map(tab => (
                <button key={tab.id} onClick={() => handleModeChange(tab.id)}
                  className={`flex-1 py-2 text-sm font-medium transition flex items-center justify-center gap-1.5 ${
                    sourceMode === tab.id
                      ? 'bg-[#0C2F2F] text-white'
                      : 'bg-white text-[#6B5E54] hover:bg-[#FAF6F1] hover:text-[#1A1412]'
                  }`}>
                  <span>{tab.icon}</span>{tab.label}
                </button>
              ))}
            </div>

            {sourceMode === 'paste' && (
              <textarea value={lessonText} onChange={e => setLessonText(e.target.value)}
                placeholder="Paste your textbook lesson here — vocabulary, grammar rules, reading passages, exercises…"
                rows={6} className="w-full border rounded-xl px-4 py-3 text-sm
 placeholder-[#9C8E82] focus:outline-none focus:border-[#D4943A] resize-none transition" style={{ background: T.cardBg, borderColor: T.border, color: T.text }} />
            )}

            {sourceMode === 'upload' && (
              <div className="space-y-2">
                <DropZone onFiles={handleAddFiles} imageCount={imageCount} />
                {files.length > 0 && (
                  <div className="space-y-1.5 max-h-72 overflow-y-auto pr-0.5">
                    {files.map(f => (
                      <FileRow key={f.id} file={f} onRemove={handleRemoveFile} onTextChange={handleFileTextChange} />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Generate content button (topic-only mode) */}
          {sourceMode === 'none' && (
            <div className="flex items-center justify-between border rounded-xl px-4 py-3" style={{ background: T.panelBg, borderColor: T.border }}>
              <div>
                <p className="text-sm font-medium" style={{ color: T.text }}>No lesson material?</p>
                <p className="text-xs mt-0.5" style={{ color: T.textFaint }}>Let AI draft vocabulary, grammar rules, examples &amp; exercises</p>
              </div>
              <button onClick={handleGenerateContent} disabled={!topic.trim() || contentGenerating}
                className="flex items-center gap-1.5 hover: border 
 hover:border-[#D4943A] text-[#D4943A] text-xs font-medium
 px-3 py-2 rounded-lg transition disabled:opacity-40 disabled:cursor-not-allowed shrink-0 ml-4" style={{ background: T.cardBg, borderColor: T.border }}>
                {contentGenerating ? <><Spinner className="h-3.5 w-3.5" />Generating…</> : <>✨ Generate content</>}
              </button>
            </div>
          )}

          {/* Description */}
          <div>
            <label className="block text-sm font-medium mb-2" style={{ color: T.text }}>
              Additional context <span className="font-normal" style={{ color: T.textFaint }}>(optional)</span>
            </label>
            <textarea value={description} onChange={e => setDescription(e.target.value)}
              placeholder="Any extra instructions or focus areas…" rows={2}
              className="w-full border rounded-xl px-4 py-3 
 placeholder-[#9C8E82] focus:outline-none focus:border-[#D4943A] resize-none transition" style={{ background: T.cardBg, borderColor: T.border, color: T.text }} />
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-red-700 text-sm">{error}</div>
          )}

          <button onClick={analyze} disabled={loading || !topic.trim() || isProcessing}
            style={{ background: 'linear-gradient(135deg,#0C2F2F,#145454)' }}
            className="w-full disabled:opacity-50 disabled:cursor-not-allowed hover:shadow-lg hover:-translate-y-px active:translate-y-0
                       text-white font-semibold py-3.5 rounded-xl transition flex items-center justify-center gap-2">
            {loading ? (
              <><Spinner className="h-5 w-5" />Analysing lesson…</>
            ) : (
              <>
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                </svg>
                Analyse &amp; Plan
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Step 2: Plan View ─────────────────────────────────────────────────────────

function PlanView({
  classId,
  inputs,
  plan,
  onGenerated,
  onBack,
}: {
  classId: string
  inputs: FormInputs
  plan: SlidePlan
  onGenerated: (p: Presentation, resourceId: string) => void
  onBack: () => void
}) {
  const { isDark } = useTheme()
  const T = {
    pageBg:    isDark ? '#0F0F1A' : '#FAF6F1',
    cardBg:    isDark ? '#1A1A2E' : '#FFFFFF',
    panelBg:   isDark ? '#1A1A2E' : '#FAF6F1',
    border:    isDark ? '#2D2D42' : '#E5DDD4',
    text:      isDark ? '#E8E6F0' : '#1A1412',
    textMuted: isDark ? '#9B99B0' : '#6B5E54',
    textFaint: isDark ? '#6B6B80' : '#9C8E82',
    inputBg:   isDark ? '#252538' : '#FFFFFF',
    hoverBg:   isDark ? '#252538' : '#FAF6F1',
    raisedBg:  isDark ? '#252538' : '#FAF6F1',
  }
  const { getToken } = useAuth()

  const [slides, setSlides]           = useState<SlidePlanItem[]>(() => plan.slides.map(s => ({ ...s, enabled: true })))
  const [editingId, setEditingId]     = useState<string | null>(null)
  const [editTitle, setEditTitle]     = useState('')
  const [showAddMenu, setShowAddMenu] = useState(false)
  const [generating, setGenerating]   = useState(false)
  const [error, setError]             = useState('')

  const activeSlides = slides.filter(s => s.enabled)

  const move = (idx: number, dir: -1 | 1) => {
    const next = idx + dir
    if (next < 0 || next >= slides.length) return
    setSlides(prev => { const arr = [...prev]; [arr[idx], arr[next]] = [arr[next], arr[idx]]; return arr })
  }

  const toggle = (id: string) =>
    setSlides(prev => prev.map(s => s.id === id ? { ...s, enabled: !s.enabled } : s))

  const remove = (id: string) =>
    setSlides(prev => prev.filter(s => s.id !== id))

  const startEdit = (s: SlidePlanItem) => { setEditingId(s.id); setEditTitle(s.proposedTitle) }

  const commitEdit = () => {
    if (editingId)
      setSlides(prev => prev.map(s => s.id === editingId ? { ...s, proposedTitle: editTitle } : s))
    setEditingId(null)
  }

  const addSlide = (type: string) => {
    const meta = SLIDE_TYPE_META[type] ?? { label: type }
    setSlides(prev => [...prev, {
      id: `add-${Date.now()}`,
      type,
      proposedTitle: `${meta.label} Slide`,
      description: `Additional ${meta.label.toLowerCase()} content`,
      enabled: true,
    }])
    setShowAddMenu(false)
  }

  const generate = async () => {
    if (activeSlides.length === 0) return
    setGenerating(true)
    setError('')
    try {
      const token = await getToken()
      const result = await api.presentations.generate(token!, {
        class_id:      classId,
        topic:         inputs.topic,
        level:         inputs.level,
        num_slides:    activeSlides.length,
        description:   inputs.description,
        lesson_text:   inputs.lessonText,
        lesson_images: inputs.lessonImages,
        slide_plan:    activeSlides.map(({ id: _id, enabled: _en, ...rest }) => rest),
        palette_name:  inputs.palette.name,
      }) as { resource_id: string; title: string; slides: Presentation['slides'] }
      const { resource_id, ...presentation } = result
      onGenerated(presentation as Presentation, resource_id)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Generation failed')
    } finally {
      setGenerating(false)
    }
  }

  const { vocabularyFound, grammarPoints, exercisesFound } = plan.summary

  return (
    <div className="min-h-screen flex items-start justify-center p-4 sm:p-8" style={{ background: T.panelBg }}>
      <div className="w-full max-w-xl">

        <div className="mb-6">
          <button onClick={onBack}
            className="flex items-center gap-1.5 hover: text-sm mb-4 transition" style={{ color: T.textFaint }}>
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            Edit form
          </button>
          <h1 className="text-xl font-bold font-['DM_Serif_Display']" style={{ color: T.text }}>{plan.suggestedTitle}</h1>
          <p className="text-sm mt-0.5" style={{ color: T.textMuted }}>{inputs.topic} · {inputs.level}</p>
        </div>

        {/* Content summary */}
        {(vocabularyFound.length > 0 || grammarPoints.length > 0 || exercisesFound) && (
          <div className="rounded-xl border p-4 mb-5" style={{ background: T.cardBg, borderColor: T.border }}>
            <p className="text-xs font-semibold uppercase tracking-wider mb-3" style={{ color: T.textFaint }}>Found in lesson</p>
            <div className="flex flex-wrap gap-2">
              {vocabularyFound.length > 0 && (
                <div className="bg-green-50 border border-green-200 rounded-lg px-3 py-1.5">
                  <p className="text-xs font-medium text-green-700 mb-1">
                    📚 {vocabularyFound.length} vocabulary word{vocabularyFound.length !== 1 ? 's' : ''}
                  </p>
                  <p className="text-xs text-green-600 truncate max-w-xs">
                    {vocabularyFound.slice(0, 6).join(', ')}{vocabularyFound.length > 6 ? '…' : ''}
                  </p>
                </div>
              )}
              {grammarPoints.map((g, i) => (
                <div key={i} className="bg-purple-50 border border-purple-200 rounded-lg px-3 py-1.5">
                  <p className="text-xs font-medium text-purple-700">📐 {g}</p>
                </div>
              ))}
              {exercisesFound && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
                  <p className="text-xs font-medium text-amber-700">✏️ Exercises found</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Slide plan */}
        <div className="rounded-2xl border overflow-hidden mb-4" style={{ background: T.cardBg, borderColor: T.border }}>
          <div className="px-5 py-3 border-b flex items-center justify-between" style={{ borderColor: T.border }}>
            <div>
              <span className="text-sm font-medium" style={{ color: T.text }}>Slide Plan</span>
              <span className="ml-2 text-xs" style={{ color: T.textFaint }}>
                {activeSlides.length} active{slides.length - activeSlides.length > 0 ? ` · ${slides.length - activeSlides.length} disabled` : ''}
              </span>
            </div>
            <div className="relative">
              <button onClick={() => setShowAddMenu(v => !v)}
                className="flex items-center gap-1 text-xs text-[#D4943A] hover:text-[#D4943A] border border-[#D4943A]/40
                           hover:border-[#D4943A] rounded-lg px-2.5 py-1 transition">
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                Add slide
              </button>
              {showAddMenu && (
                <div className="absolute right-0 top-8 z-20 border rounded-xl shadow-2xl overflow-hidden w-40 py-1" style={{ background: T.cardBg, borderColor: T.border }}>
                  {ADD_SLIDE_TYPES.map(t => {
                    const m = SLIDE_TYPE_META[t]
                    return (
                      <button key={t} onClick={() => addSlide(t)}
                        className="w-full text-left px-4 py-2 text-sm transition flex items-center gap-2 hover:bg-[#FAF6F1]"
                        style={{ background: T.panelBg, color: T.text }}>
                        <span className={`text-xs font-semibold ${m.color}`}>{m.label}</span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="divide-y divide-[#E5DDD4]/70 max-h-96 overflow-y-auto">
            {slides.map((s, idx) => (
              <div key={s.id} className={`flex items-center gap-3 px-4 py-2.5 transition ${s.enabled ? '' : 'opacity-40'}`}>
                <button onClick={() => toggle(s.id)}
                  className={`w-5 h-5 rounded-full border-2 shrink-0 transition flex items-center justify-center ${s.enabled ? 'bg-[#0C2F2F] border-[#0C2F2F]' : 'hover:border-[#9C8E82]'}`}
                  style={s.enabled ? undefined : { borderColor: T.border }}>
                  {s.enabled && (
                    <svg className="w-2.5 h-2.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                    </svg>
                  )}
                </button>
                <span className="text-xs w-4 shrink-0" style={{ color: T.textFaint }}>{idx + 1}</span>
                <TypeBadge type={s.type} />
                <div className="flex-1 min-w-0">
                  {editingId === s.id ? (
                    <input autoFocus value={editTitle} onChange={e => setEditTitle(e.target.value)}
                      onBlur={commitEdit} onKeyDown={e => { if (e.key === 'Enter') commitEdit() }}
                      className="w-full border border-[#D4943A] rounded px-2 py-0.5 text-sm focus:outline-none"
                      style={{ background: T.cardBg, color: T.text }} />
                  ) : (
                    <button onClick={() => startEdit(s)}
                      className="text-sm text-left truncate w-full transition group" style={{ color: T.text }}>
                      {s.proposedTitle}
                      <span className="ml-1.5 text-xs" style={{ color: T.textFaint }}>✏️</span>
                    </button>
                  )}
                  {s.description && editingId !== s.id && (
                    <p className="text-xs truncate mt-0.5" style={{ color: T.textFaint }}>{s.description}</p>
                  )}
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button onClick={() => move(idx, -1)} disabled={idx === 0}
                    className="p-1 disabled:opacity-20 transition" style={{ color: T.textFaint }}>
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                    </svg>
                  </button>
                  <button onClick={() => move(idx, 1)} disabled={idx === slides.length - 1}
                    className="p-1 disabled:opacity-20 transition" style={{ color: T.textFaint }}>
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>
                  <button onClick={() => remove(s.id)}
                    className="p-1 transition ml-0.5" style={{ color: T.textFaint }}>
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="border rounded-xl px-4 py-3 mb-4 text-xs flex gap-2" style={{ background: T.panelBg, borderColor: T.border, color: T.textMuted }}>
          <span>💡</span>
          <span>Toggle slides on/off, reorder with arrows, click a title to rename, or add more slide types.</span>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-red-700 text-sm mb-4">{error}</div>
        )}

        <button onClick={generate} disabled={generating || activeSlides.length === 0}
          style={{ background: 'linear-gradient(135deg,#0C2F2F,#145454)' }}
          className="w-full disabled:opacity-50 disabled:cursor-not-allowed hover:shadow-lg hover:-translate-y-px active:translate-y-0
                     text-white font-semibold py-3.5 rounded-xl transition flex items-center justify-center gap-2">
          {generating ? (
            <><Spinner className="h-5 w-5" />Generating {activeSlides.length} slides…</>
          ) : (
            <>
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              Generate Presentation ({activeSlides.length} slides)
            </>
          )}
        </button>
      </div>
    </div>
  )
}

// ── Step 3: Results View ──────────────────────────────────────────────────────

function ResultsView({
  classId,
  presentation,
  resourceId,
  palette,
  onReset,
}: {
  classId: string
  presentation: Presentation
  resourceId: string
  palette: ColorPalette
  onReset: () => void
}) {
  const { isDark } = useTheme()
  const T = {
    pageBg:    isDark ? '#0F0F1A' : '#FAF6F1',
    cardBg:    isDark ? '#1A1A2E' : '#FFFFFF',
    panelBg:   isDark ? '#1A1A2E' : '#FAF6F1',
    border:    isDark ? '#2D2D42' : '#E5DDD4',
    text:      isDark ? '#E8E6F0' : '#1A1412',
    textMuted: isDark ? '#9B99B0' : '#6B5E54',
    textFaint: isDark ? '#6B6B80' : '#9C8E82',
    inputBg:   isDark ? '#252538' : '#FFFFFF',
    hoverBg:   isDark ? '#252538' : '#FAF6F1',
    raisedBg:  isDark ? '#252538' : '#FAF6F1',
  }
  const { getToken } = useAuth()
  const navigate = useNavigate()

  const [presenting, setPresenting] = useState(false)
  const [selected, setSelected]     = useState<number | null>(null)
  const [liked, setLiked]           = useState<boolean | null>(null)
  const [comment, setComment]       = useState('')
  const [ratingSent, setRatingSent] = useState(false)
  const [ratingBusy, setRatingBusy] = useState(false)

  const submitRating = async () => {
    if (liked === null || ratingBusy) return
    setRatingBusy(true)
    try {
      const token = await getToken()
      await api.presentations.rate(token!, resourceId, liked, comment)
      setRatingSent(true)
    } catch { /* best-effort */ }
    setRatingBusy(false)
  }


  const selectedSlide = selected !== null ? presentation.slides[selected] : null

  return (
    <div className="min-h-screen p-4 sm:p-8 flex items-start justify-center" style={{ background: T.panelBg }}>
      <div className="w-full max-w-2xl">

        {/* Header */}
        <div className="text-center mb-6 sm:mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-green-50 border border-green-200 mb-4">
            <svg className="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold font-['DM_Serif_Display'] mb-1" style={{ color: T.text }}>{presentation.title}</h1>
          <p className="text-sm" style={{ color: T.textMuted }}>{presentation.slides.length} slides generated</p>
        </div>

        {/* Slide list */}
        <div className="rounded-2xl border overflow-hidden mb-4" style={{ background: T.cardBg, borderColor: T.border }}>
          <div className="px-5 py-3 border-b flex items-center justify-between" style={{ borderColor: T.border }}>
            <p className="text-sm font-medium" style={{ color: T.textMuted }}>Slides</p>
            <p className="text-xs" style={{ color: T.textFaint }}>Click a slide to preview teacher notes</p>
          </div>
          <div className="divide-y divide-[#E5DDD4]/60 max-h-80 overflow-y-auto">
            {presentation.slides.map((s, i) => (
              <button key={i} onClick={() => setSelected(selected === i ? null : i)}
                className={`w-full flex items-center gap-3 px-5 py-3 text-left transition ${
                  selected === i ? 'bg-[#FAF6F1] border-l-2 border-l-[#D4943A]' : 'hover:bg-[#FAF6F1]'
                }`}>
                <div className="w-6 h-6 rounded-full flex items-center justify-center shrink-0" style={{ background: T.panelBg }}>
                  <span className="text-xs font-medium" style={{ color: T.textFaint }}>{i + 1}</span>
                </div>
                <p className="flex-1 text-sm truncate" style={{ color: T.text }}>{s.title}</p>
                <SlideTypeBadge slide={s} index={i} />
              </button>
            ))}
          </div>
          {selectedSlide && (
            <div className="border-t px-5 py-4" style={{ background: T.panelBg, borderColor: T.border }}>
              <p className="text-xs font-semibold text-[#D4943A] uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                </svg>
                Teacher Notes — Slide {selected! + 1}
              </p>
              <p className="text-sm leading-relaxed" style={{ color: T.text }}>
                {selectedSlide.speakerNotes || 'No notes for this slide.'}
              </p>
            </div>
          )}
        </div>

        {/* Info */}
        <div className="border rounded-xl px-4 py-3 mb-4 flex gap-3" style={{ background: T.panelBg, borderColor: T.border }}>
          <span className="text-[#D4943A] text-base shrink-0">💡</span>
          <p className="text-xs leading-relaxed" style={{ color: T.textMuted }}>
            Use arrow keys or click the controls to navigate slides. Press <strong>F</strong> for fullscreen
            and <strong>S</strong> to open speaker notes.
          </p>
        </div>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row gap-3">
          <button onClick={onReset}
            className="w-full flex items-center gap-2 hover: border 
 hover:border-[#9C8E82] rounded-xl px-5 py-3 text-sm font-medium transition hover:shadow-md hover:-translate-y-px" style={{ borderColor: T.border, color: T.textMuted }}>
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            New Presentation
          </button>

          <button onClick={() => setPresenting(true)}
            style={{ background: 'linear-gradient(135deg,#0C2F2F,#145454)' }}
            className="flex-1 hover:shadow-lg hover:-translate-y-px active:translate-y-0
                       text-white font-semibold py-3 rounded-xl transition flex items-center justify-center gap-2">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            Present
          </button>
        </div>

        {presenting && (
          <RevealPresentation
            presentation={presentation}
            palette={palette}
            onClose={() => setPresenting(false)}
          />
        )}

        {/* Rating */}
        <div className="rounded-2xl border p-6 mt-4" style={{ background: T.cardBg, borderColor: T.border }}>
          {ratingSent ? (
            <div className="text-center py-2">
              <p className="text-2xl mb-2">🙏</p>
              <p className="font-semibold" style={{ color: T.text }}>Thanks for the feedback!</p>
              <p className="text-sm mt-1" style={{ color: T.textMuted }}>
                Your feedback helps improve future presentations.
                {liked && ' This presentation will be used as a reference for future generations.'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm font-medium text-center" style={{ color: T.text }}>Did this presentation work for your class?</p>
              <ThumbRating value={liked} onChange={setLiked} />
              {liked !== null && (
                <div className="space-y-3">
                  <textarea value={comment} onChange={e => setComment(e.target.value)}
                    placeholder={liked ? 'Optional: what worked well?' : 'Optional: what could be improved?'}
                    rows={2}
                    className="w-full border rounded-xl px-4 py-2.5 text-sm 
 placeholder-[#9C8E82] focus:outline-none focus:border-[#D4943A] resize-none transition" style={{ background: T.cardBg, borderColor: T.border, color: T.text }} />
                  <button onClick={submitRating} disabled={ratingBusy}
                    style={{ background: 'linear-gradient(135deg,#0C2F2F,#145454)' }}
                    className="w-full py-2.5 rounded-xl disabled:opacity-50 hover:shadow-lg hover:-translate-y-px active:translate-y-0
                               text-white text-sm font-semibold transition">
                    {ratingBusy ? 'Sending…' : 'Submit feedback'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-center mt-6">
          <button onClick={() => navigate(`/classes/${classId}`)}
            className="text-xs hover: transition" style={{ color: T.textFaint }}>
            ← Back to class
          </button>
        </div>

      </div>
    </div>
  )
}

// ── Main orchestrator ─────────────────────────────────────────────────────────

type Step = 'form' | 'plan' | 'results'

export default function PresentationWorkflow() {
  const { id: classId = '' } = useParams<{ id: string }>()

  // We try to read the class for pre-filling, but fall back gracefully
  const { getToken } = useAuth()
  const [defaultLevel, setDefaultLevel] = useState('B1')
  const [defaultTopic, setDefaultTopic] = useState('')

  // Load class data once for pre-fills
  useEffect(() => {
    ;(async () => {
      try {
        const token = await getToken()
        if (!token || !classId) return
        const cls = await api.classes.get(token, classId)
        if (cls.level) setDefaultLevel(cls.level)
        if (cls.topic) setDefaultTopic(cls.topic)
      } catch { /* ignore */ }
    })()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classId])

  const [step, setStep]               = useState<Step>('form')
  const [formInputs, setFormInputs]   = useState<FormInputs | null>(null)
  const [plan, setPlan]               = useState<SlidePlan | null>(null)
  const [presentation, setPresentation] = useState<Presentation | null>(null)
  const [resourceId, setResourceId]   = useState('')

  const handleAnalyzed = (inputs: FormInputs, p: SlidePlan) => {
    setFormInputs(inputs)
    setPlan(p)
    setStep('plan')
  }

  const handleGenerated = (p: Presentation, rid: string) => {
    setPresentation(p)
    setResourceId(rid)
    setStep('results')
  }

  const handleReset = () => {
    setStep('form')
    setPlan(null)
    setPresentation(null)
    setResourceId('')
  }

  if (step === 'plan' && formInputs && plan) {
    return (
      <PlanView
        classId={classId}
        inputs={formInputs}
        plan={plan}
        onGenerated={handleGenerated}
        onBack={() => setStep('form')}
      />
    )
  }

  if (step === 'results' && presentation && formInputs) {
    return (
      <ResultsView
        classId={classId}
        presentation={presentation}
        resourceId={resourceId}
        palette={formInputs.palette}
        onReset={handleReset}
      />
    )
  }

  return (
    <FormView
      classId={classId}
      defaultLevel={defaultLevel}
      defaultTopic={defaultTopic}
      onAnalyzed={handleAnalyzed}
    />
  )
}
