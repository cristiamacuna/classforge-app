export const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8080'

// Set by ImpersonationContext when an admin impersonates a teacher.
// Persisted in sessionStorage so the token survives F5 reloads.
const _SESSION_KEY = 'cf_impersonate_token'
let _impersonateToken: string | null = sessionStorage.getItem(_SESSION_KEY)

export function setImpersonateToken(token: string | null) {
  _impersonateToken = token
  if (token) {
    sessionStorage.setItem(_SESSION_KEY, token)
  } else {
    sessionStorage.removeItem(_SESSION_KEY)
  }
}

async function request<T>(path: string, token: string, options?: RequestInit): Promise<T> {
  const extraHeaders: Record<string, string> = {}
  if (_impersonateToken) {
    extraHeaders['X-Impersonate-Token'] = _impersonateToken
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...extraHeaders,
      ...options?.headers,
    },
  })

  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.error ?? `Request failed: ${res.status}`)
  }

  if (res.status === 204 || res.headers.get('content-length') === '0') {
    return undefined as T
  }

  return res.json()
}

export interface Student {
  id: string
  first_name: string
  last_name: string
  email?: string
  created_at: string
  updated_at: string
}

export interface CreateStudentData {
  class_id: string
  first_name: string
  last_name: string
  email?: string
}

export interface UpdateStudentData {
  first_name?: string
  last_name?: string
  email?: string
}

export interface Class {
  id: string
  teacher_id: string
  name: string
  subject: string
  level: string
  topic?: string
  description?: string
  start_date?: string
  end_date?: string
  ended_at?: string
  created_at: string
  updated_at: string
  students?: Student[]
}

export interface CreateClassData {
  name: string
  level: string
  topic?: string
  description?: string
  start_date?: string
  end_date?: string
}

export interface UpdateClassData {
  name?: string
  level?: string
  topic?: string
  description?: string
  start_date?: string
  end_date?: string
  ended_at?: string
  clear_ended_at?: boolean
}

export interface GeneratedResource {
  id: string
  class_id: string
  type: 'presentation' | 'activity' | 'quiz'
  topic: string
  content: Record<string, unknown>
  created_at: string
}

export const api = {
  teachers: {
    me: (token: string, data: { email: string; full_name: string }) =>
      request('/api/teachers/me', token, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
  },
  classes: {
    list: (token: string) =>
      request<Class[]>('/api/classes', token),
    get: (token: string, id: string) =>
      request<Class>(`/api/classes/${id}`, token),
    create: (token: string, data: CreateClassData) =>
      request<Class>('/api/classes', token, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    update: (token: string, id: string, data: UpdateClassData) =>
      request<Class>(`/api/classes/${id}`, token, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    delete: (token: string, id: string) =>
      request<void>(`/api/classes/${id}`, token, { method: 'DELETE' }),
  },
  students: {
    list: (token: string, classId: string) =>
      request<Student[]>(`/api/students?class_id=${classId}`, token),
    create: (token: string, data: CreateStudentData) =>
      request<Student>('/api/students', token, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    update: (token: string, id: string, data: UpdateStudentData) =>
      request<Student>(`/api/students/${id}`, token, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
    delete: (token: string, id: string) =>
      request<void>(`/api/students/${id}`, token, { method: 'DELETE' }),
  },
  presentations: {
    generateContent: (
      token: string,
      classId: string,
      topic: string,
      level: string,
      description: string,
    ) =>
      request<{ lessonText: string }>(
        '/api/presentations?action=generate-content',
        token,
        { method: 'POST', body: JSON.stringify({ class_id: classId, topic, level, description }) },
      ),

    analyze: (
      token: string,
      data: {
        class_id: string
        topic: string
        level: string
        num_slides: number
        description: string
        lesson_text: string
        lesson_images: { base64: string; mime: string }[]
      },
    ) =>
      request<{ suggestedTitle: string; summary: unknown; slides: unknown[] }>(
        '/api/presentations?action=analyze',
        token,
        { method: 'POST', body: JSON.stringify(data) },
      ),

    generate: (
      token: string,
      data: {
        class_id: string
        topic: string
        level: string
        num_slides: number
        description: string
        lesson_text: string
        lesson_images: { base64: string; mime: string }[]
        slide_plan: unknown[]
        palette_name: string
      },
    ) =>
      request<{ resource_id: string; title: string; slides: unknown[] }>(
        '/api/presentations?action=generate',
        token,
        { method: 'POST', body: JSON.stringify(data) },
      ),

    extractPdf: async (token: string, file: File): Promise<{ text: string }> => {
      const formData = new FormData()
      formData.append('file', file)
      const res = await fetch(`${BASE_URL}/api/presentations?action=extract-pdf`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error((body as { error?: string }).error ?? `Request failed: ${res.status}`)
      }
      return res.json()
    },

    rate: (
      token: string,
      resourceId: string,
      liked: boolean,
      comment: string,
      slides?: unknown[],
    ) =>
      request<void>(`/api/presentations/${resourceId}/rate`, token, {
        method: 'POST',
        body: JSON.stringify({ liked, comment, slides }),
      }),

    list: (token: string, classId: string) =>
      request<GeneratedResource[]>(`/api/resources?class_id=${classId}&type=presentation`, token),

    getResource: (token: string, id: string) =>
      request<GeneratedResource>(`/api/resources/${id}`, token),

    deleteResource: (token: string, id: string) =>
      request<void>(`/api/resources/${id}`, token, { method: 'DELETE' }),
  },

  exams: {
    list: (token: string, classId: string) =>
      request<Exam[]>(`/api/exams?class_id=${classId}`, token),
    get: (token: string, id: string) =>
      request<Exam>(`/api/exams/${id}`, token),
    delete: (token: string, id: string) =>
      request<void>(`/api/exams/${id}`, token, { method: 'DELETE' }),
    bulkDelete: (token: string, ids: string[]) =>
      request<void>('/api/exams', token, { method: 'DELETE', body: JSON.stringify({ ids }) }),
    process: (token: string, id: string, excludedSegments?: { start_ms: number; end_ms: number }[]) =>
      request<{ status: string }>(`/api/exams/${id}/process`, token, {
        method: 'POST',
        body: JSON.stringify({ excluded_segments: excludedSegments ?? [] }),
      }),
    updateSpeakers: (token: string, id: string, names: Record<string, string>) =>
      request<Exam>(`/api/exams/${id}/speakers`, token, {
        method: 'PATCH',
        body: JSON.stringify(names),
      }),
    upload: async (
      token: string,
      classId: string,
      files: File[],
      options?: { teacherInAudio?: boolean; speakersExpected?: number },
    ): Promise<Exam[]> => {
      const formData = new FormData()
      formData.append('class_id', classId)
      files.forEach(f => formData.append('files', f))
      if (options?.teacherInAudio !== undefined)
        formData.append('teacher_in_audio', String(options.teacherInAudio))
      if (options?.speakersExpected !== undefined)
        formData.append('speakers_expected', String(options.speakersExpected))
      const res = await fetch(`${BASE_URL}/api/exams/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error((body as { error?: string }).error ?? `Upload failed: ${res.status}`)
      }
      return res.json()
    },
  },
  enrollment: {
    status: (token: string) =>
      request<{ enrolled: boolean }>('/api/teacher/enrollment', token),
    delete: (token: string) =>
      request<void>('/api/teacher/enrollment', token, { method: 'DELETE' }),
    enroll: async (token: string, file: File): Promise<{ enrolled: boolean }> => {
      const formData = new FormData()
      formData.append('audio', file)
      const res = await fetch(`${BASE_URL}/api/teacher/enroll`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error((body as { error?: string }).error ?? `Enrollment failed: ${res.status}`)
      }
      return res.json()
    },
  },

  agent: {
    listConversations: (token: string, classId?: string) =>
      request<
        Array<{ id: string; class_id: string; title: string; created_at: string; updated_at: string }>
      >(
        `/api/conversations${classId ? `?class_id=${classId}` : ''}`,
        token,
      ),

    createConversation: (token: string, classId?: string, title?: string) =>
      request<{ id: string; class_id: string; title: string }>(
        '/api/conversations',
        token,
        {
          method: 'POST',
          body: JSON.stringify({
            class_id: classId,
            ...(title ? { title } : {}),
          }),
        },
      ),

    getConversation: (token: string, id: string) =>
      request<{ id: string; messages: AgentMessage[] }>(`/api/conversations/${id}`, token),

    chat: (
      token: string,
      convId: string,
      message: string,
      context?: Record<string, string>,
      pageContext?: { page_type: string; resource_id?: string } | null,
    ) =>
      request<{ user_message: AgentMessage; assistant_message: AgentMessage }>(
        `/api/conversations/${convId}/chat`,
        token,
        {
          method: 'POST',
          body: JSON.stringify({
            message,
            context,
            ...(pageContext != null ? { page_context: pageContext } : {}),
          }),
        },
      ),
  },

}

export type ExamStatus = 'pending_review' | 'pending' | 'processing' | 'completed' | 'failed'

export interface Syllable {
  syllable: string
  accuracy_score: number
}

export interface WordScore {
  word: string
  raw_word?: string
  low_confidence?: boolean
  low_confidence_reason?: string
  accuracy_score: number
  error_type?: string
  syllables?: Syllable[]
}

export interface GrammarError {
  phrase: string
  likely_intended?: string
  error: string
  correction?: string
  segment_index?: number
}

export interface Transcript {
  speaker_id: string
  text: string
  spoken_text?: string
  raw_text?: string
  likely_intended_text?: string
  low_confidence?: boolean
  low_confidence_reason?: string
  low_confidence_logprob?: number
  offset_ms: number
  duration_ms: number
  words?: WordScore[]
}

export interface SpeakerScore {
  speaker_id: string
  accuracy_score: number
  fluency_score: number
  prosody_score: number
  completeness_score: number
  pron_score: number
  grammar_score: number
  vocabulary_score: number
  topic_score: number
  grammar_errors?: GrammarError[]
  feedback?: string
  words: WordScore[]
}

export interface ExamEvent {
  id: string
  status: ExamStatus
  updated_at: string
}

export interface Exam {
  id: string
  class_id: string
  title: string
  status: ExamStatus
  error?: string
  created_at: string
  updated_at: string
  teacher_in_audio: boolean
  speakers_expected: number
  speaker_names?: Record<string, string>
  suggested_names?: string[]
  transcripts?: Transcript[]
  scores?: SpeakerScore[]
}

export interface AgentMessage {
  id: string
  conversation_id: string
  role: 'user' | 'assistant'
  content: string
  created_at: string
}

// ── Admin & Feedback ─────────────────────────────────────────────────────────

export interface AdminStats {
  total_teachers: number
  total_classes: number
  total_students: number
  open_feedback: number
}

export interface AdminTeacher {
  id: string
  clerk_id: string
  email: string
  full_name: string
  admin_seen_at?: string
  created_at: string
  classes?: { id: string; name: string; subject: string; level: string }[]
}

export interface AdminNotifications {
  new_teachers: number
  open_feedback: number
}

export interface FeedbackItem {
  id: string
  clerk_id: string
  message: string
  category: string
  status: string
  admin_note?: string
  created_at: string
  updated_at: string
}

export interface TeacherUsageSummary {
  teacher_clerk_id: string
  email: string
  total_calls: number
  prompt_tokens: number
  completion_tokens: number
  total_tokens: number
  audio_seconds: number
}

export interface TeacherUsageBreakdown {
  service: string
  feature: string
  total_calls: number
  prompt_tokens: number
  completion_tokens: number
  audio_seconds: number
}

export interface ImpersonationSession {
  token: string
  session_id: string
  expires_at: string
}

export const adminApi = {
  stats: (token: string) =>
    request<AdminStats>('/api/admin/stats', token),

  teachers: (token: string) =>
    request<AdminTeacher[]>('/api/admin/teachers', token),

  notifications: (token: string) =>
    request<AdminNotifications>('/api/admin/notifications', token),

  markTeacherSeen: (token: string, clerkId: string) =>
    request<void>(`/api/admin/teachers/${clerkId}/seen`, token, { method: 'PATCH' }),

  feedback: {
    list: (token: string, status?: string) =>
      request<FeedbackItem[]>(`/api/admin/feedback${status ? `?status=${status}` : ''}`, token),
  update: (token: string, id: string, data: { status: string; admin_note?: string }) =>
    request<FeedbackItem>(`/api/admin/feedback/${id}`, token, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  },

  usage: (token: string) =>
    request<TeacherUsageSummary[]>('/api/admin/usage', token),

  usageBreakdown: (token: string, clerkId: string) =>
    request<TeacherUsageBreakdown[]>(`/api/admin/usage/${clerkId}`, token),

  impersonate: {
    start: (token: string, clerkId: string) =>
      request<ImpersonationSession>(`/api/admin/impersonate/${clerkId}`, token, { method: 'POST' }),
    end: (token: string, sessionId: string) =>
      request<void>(`/api/admin/impersonate/${sessionId}/end`, token, { method: 'PATCH' }),
  },
}

export const feedbackApi = {
  submit: (token: string, data: { message: string; category?: string }) =>
    request<FeedbackItem>('/api/feedback', token, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
}

export interface WhatsNewRelease {
  id: string
  version: string
  content: string
  published: boolean
  created_at: string
}

export const whatsNewApi = {
  getLatest: (token: string) =>
    request<WhatsNewRelease>('/api/whats-new', token),

  create: (token: string, data: { version: string; content: string; published: boolean }) =>
    request<WhatsNewRelease>('/api/admin/whats-new', token, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
}
