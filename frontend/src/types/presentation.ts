// ── Domain types ──────────────────────────────────────────────────────────────

export interface VocabItem {
  word: string
  definition: string
  example: string
  imageKeyword?: string
  imageUrl?: string
}

export interface Slide {
  title: string
  subtitle?: string
  bullets?: string[]
  note?: string
  vocabulary?: VocabItem[]
  examples?: string[]
  exercise?: string[]
  contentImageUrl?: string
  speakerNotes: string
  imageKeyword: string
  imageUrl: string
}

export interface Presentation {
  title: string
  slides: Slide[]
}

// ── Plan types ────────────────────────────────────────────────────────────────

export interface SlidePlanItem {
  id: string
  type: string          // title|objectives|warmup|vocabulary|grammar|examples|practice|activity|wrapup
  proposedTitle: string
  description: string
  enabled: boolean      // teacher-controlled (not sent from backend, added on frontend)
}

export interface SlidePlan {
  suggestedTitle: string
  summary: {
    vocabularyFound: string[]
    grammarPoints: string[]
    exercisesFound: boolean
  }
  slides: SlidePlanItem[]
}

// All inputs needed to call /generate (passed from form → plan view)
export interface FormInputs {
  topic: string
  level: string
  numSlides: number
  description: string
  lessonText: string
  lessonImages: { base64: string; mime: string }[]
  palette: ColorPalette
  useImageBg: boolean
}

export interface UploadedFile {
  id: string
  name: string
  size: number
  fileType: 'pdf' | 'image'
  status: 'extracting' | 'done' | 'error'
  text?: string
  base64?: string
  mime?: string
  preview?: string
  error?: string
}

export interface ColorPalette {
  name: string
  accent1: string     // light accent — highlights, vocab word text
  accent2: string     // mid accent  — bullets ▸, numbered items, subtitle
  accent3: string     // strong accent — title bar, circle fills
  ruleText: string    // rule/note body text
  ruleIcon: string    // rule/note border + icon
  ruleBg: string      // rule box background
  textBody: string    // general body text
  textSub: string     // secondary / example italic text
  cardBg: string      // vocab card background
  cardBorder: string  // vocab card border
  slideBg: string     // slide background fallback
}

export interface LessonImage {
  base64: string
  mime: string
}

// ── Palette system ────────────────────────────────────────────────────────────

export function hslToHex(h: number, s: number, l: number): string {
  s /= 100; l /= 100
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    const c = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1)
    return Math.round(255 * c).toString(16).padStart(2, '0').toUpperCase()
  }
  return `${f(0)}${f(8)}${f(4)}`
}

export const PRESET_PALETTES: ColorPalette[] = [
  {
    name: 'Indigo Night',
    accent1: 'A5B4FC', accent2: '818CF8', accent3: '4F46E5',
    ruleText: 'FDE68A', ruleIcon: 'F59E0B', ruleBg: '78350F',
    textBody: 'CBD5E1', textSub: '64748B',
    cardBg: '1E293B', cardBorder: '334155', slideBg: '0F172A',
  },
  {
    name: 'Ocean',
    accent1: '7DD3E0', accent2: '06B6D4', accent3: '0E7490',
    ruleText: 'FED7AA', ruleIcon: 'F97316', ruleBg: '431407',
    textBody: 'E0F2FE', textSub: '64748B',
    cardBg: '0C2340', cardBorder: '164E63', slideBg: '030F1C',
  },
  {
    name: 'Emerald',
    accent1: '86EFAC', accent2: '4ADE80', accent3: '16A34A',
    ruleText: 'FEF08A', ruleIcon: 'EAB308', ruleBg: '365314',
    textBody: 'DCFCE7', textSub: '6B7280',
    cardBg: '052E16', cardBorder: '166534', slideBg: '021207',
  },
  {
    name: 'Sunset',
    accent1: 'FCA5A5', accent2: 'F87171', accent3: 'DC2626',
    ruleText: 'FDE68A', ruleIcon: 'F59E0B', ruleBg: '78350F',
    textBody: 'FEE2E2', textSub: '64748B',
    cardBg: '2D1111', cardBorder: '7F1D1D', slideBg: '150808',
  },
  {
    name: 'Violet',
    accent1: 'D8B4FE', accent2: 'A855F7', accent3: '7C3AED',
    ruleText: 'FDE68A', ruleIcon: 'F59E0B', ruleBg: '432135',
    textBody: 'EDE9FE', textSub: '64748B',
    cardBg: '1C0D2E', cardBorder: '4C1D95', slideBg: '0D0618',
  },
  {
    name: 'Crimson',
    accent1: 'FDA4AF', accent2: 'FB7185', accent3: 'E11D48',
    ruleText: 'BBFBD5', ruleIcon: '34D399', ruleBg: '064E3B',
    textBody: 'FFE4E6', textSub: '64748B',
    cardBg: '1C0810', cardBorder: '9F1239', slideBg: '0C0308',
  },
]

const PALETTE_NAMES = ['Aurora', 'Cosmic', 'Prism', 'Nebula', 'Horizon', 'Eclipse', 'Nova', 'Zenith']

export function generateRandomPalette(): ColorPalette {
  const hue     = Math.floor(Math.random() * 360)
  const ruleHue = (hue + 40 + Math.floor(Math.random() * 40)) % 360
  const name    = PALETTE_NAMES[Math.floor(Math.random() * PALETTE_NAMES.length)]
  return {
    name,
    accent1: hslToHex(hue, 75, 80),
    accent2: hslToHex(hue, 80, 65),
    accent3: hslToHex(hue, 85, 42),
    ruleText: hslToHex(ruleHue, 90, 85),
    ruleIcon: hslToHex(ruleHue, 85, 58),
    ruleBg:   hslToHex(ruleHue, 70, 14),
    textBody: hslToHex(hue, 28, 85),
    textSub:  '64748B',
    cardBg:   hslToHex(hue, 42, 10),
    cardBorder: hslToHex(hue, 36, 18),
    slideBg:  hslToHex(hue, 48, 5),
  }
}

// ── Duration options ──────────────────────────────────────────────────────────

export const DURATION_OPTIONS = [
  { label: '30m', minutes: 30,  slides: 6  },
  { label: '45m', minutes: 45,  slides: 8  },
  { label: '60m', minutes: 60,  slides: 10 },
  { label: '90m', minutes: 90,  slides: 15 },
  { label: '2h',  minutes: 120, slides: 20 },
]

export type SourceMode = 'none' | 'paste' | 'upload'
