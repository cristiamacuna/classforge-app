import { useEffect, useRef, useState, useCallback } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '@clerk/react'
import ReactMarkdown from 'react-markdown'
import { api, type AgentMessage, type Class } from '../lib/api'
import { useAgent } from '../contexts/AgentContext'
import { useTheme } from '../contexts/ThemeContext'

// ── Typing indicator ──────────────────────────────────────────────────────────

function TypingDots({ dotColor }: { dotColor: string }) {
  return (
    <div className="flex items-center gap-1 px-4 py-3">
      {[0, 1, 2].map(i => (
        <span
          key={i}
          className="w-2 h-2 rounded-full"
          style={{ backgroundColor: dotColor, opacity: 0.6, animation: `agentBounce 1.2s ease-in-out ${i * 0.2}s infinite` }}
        />
      ))}
      <style>{`
        @keyframes agentBounce {
          0%, 80%, 100% { transform: translateY(0); opacity: 0.4; }
          40% { transform: translateY(-6px); opacity: 1; }
        }
      `}</style>
    </div>
  )
}

// ── Message bubble ────────────────────────────────────────────────────────────

function MessageBubble({ msg, isDark }: { msg: AgentMessage; isDark: boolean }) {
  const isUser = msg.role === 'user'
  const userBg = isDark
    ? 'linear-gradient(135deg, #6B5DE7, #4A3FBF)'
    : 'linear-gradient(135deg, #3A6B4A, #1C2B1E)'
  const assistantBg  = isDark ? '#252538' : '#EAF0EC'
  const assistantText = isDark ? '#E8E6F0' : '#0F172A'
  const strongColor  = isDark ? '#A78BFA' : '#3A6B4A'
  const codeColor    = isDark ? '#2D2D42' : '#D5DDD7'
  const hrColor      = isDark ? '#2D2D42' : '#D5DDD7'

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'} mb-3`}>
      <div
        className={`max-w-[78%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${
          isUser
            ? 'rounded-tr-sm text-white whitespace-pre-wrap'
            : 'rounded-tl-sm agent-prose'
        }`}
        style={isUser
          ? { background: userBg }
          : { backgroundColor: assistantBg, color: assistantText }
        }
      >
        {isUser ? msg.content : (
          <ReactMarkdown
            components={{
              p:      ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
              strong: ({ children }) => <strong style={{ fontWeight: 700, color: strongColor }}>{children}</strong>,
              em:     ({ children }) => <em className="italic">{children}</em>,
              ul:     ({ children }) => <ul className="mt-1 mb-2 space-y-1 list-none">{children}</ul>,
              ol:     ({ children }) => <ol className="mt-1 mb-2 space-y-1 list-decimal list-inside">{children}</ol>,
              li:     ({ children }) => <li className="flex gap-1.5"><span style={{ color: strongColor, marginTop: '2px', flexShrink: 0 }}>•</span><span>{children}</span></li>,
              h1:     ({ children }) => <p style={{ fontWeight: 700, color: isDark ? '#E8E6F0' : '#1C2B1E', marginBottom: '4px' }}>{children}</p>,
              h2:     ({ children }) => <p style={{ fontWeight: 700, color: isDark ? '#E8E6F0' : '#1C2B1E', marginBottom: '4px' }}>{children}</p>,
              h3:     ({ children }) => <p style={{ fontWeight: 600, color: isDark ? '#C8B8F8' : '#1C2B1E', marginBottom: '4px' }}>{children}</p>,
              code:   ({ children }) => <code style={{ backgroundColor: codeColor, padding: '1px 4px', borderRadius: '4px', fontSize: '12px', fontFamily: 'monospace' }}>{children}</code>,
              hr:     () => <hr style={{ borderColor: hrColor, margin: '8px 0' }} />,
            }}
          >
            {msg.content}
          </ReactMarkdown>
        )}
      </div>
    </div>
  )
}

// ── Session list item ─────────────────────────────────────────────────────────

function fmtRelative(iso: string) {
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  return `${Math.floor(hrs / 24)}d ago`
}

// ── Main widget — right-side drawer ──────────────────────────────────────────

type Session = { id: string; title: string; updated_at: string }

export function AgentWidget() {
  const { getToken } = useAuth()
  const { isOpen, close, pageContext, forceNewSession, clearNewSessionFlag } = useAgent()
  const { isDark } = useTheme()
  const location = useLocation()

  const classIdMatch = location.pathname.match(/^\/classes\/([^/]+)/)
  const classId = classIdMatch?.[1] ?? null
  const effectivePageContext = pageContext
    ?? (classId ? { page_type: 'class' as const } : null)

  const [messages, setMessages]   = useState<AgentMessage[]>([])
  const [convId, setConvId]       = useState<string | null>(null)
  const [input, setInput]         = useState('')
  const [sending, setSending]     = useState(false)
  const [classData, setClassData] = useState<Class | null>(null)
  const [initializing, setInitializing] = useState(false)
  const [sessions, setSessions]   = useState<Session[]>([])
  const [showSessions, setShowSessions] = useState(false)

  const messagesEndRef = useRef<HTMLDivElement>(null)
  const drawerRef = useRef<HTMLDivElement>(null)

  // ── Theme colours ─────────────────────────────────────────────────────────
  const T = {
    drawerBg:       isDark ? '#0F0F1A' : '#F4F1EB',
    drawerBorder:   isDark ? '#2D2D42' : '#D5DDD7',
    drawerShadow:   isDark ? '-8px 0 40px rgba(0,0,0,0.5)' : '-8px 0 40px rgba(28,43,30,0.15)',
    headerGrad:     isDark
      ? 'linear-gradient(135deg, #3D2B72 0%, #251B4E 100%)'
      : 'linear-gradient(135deg, #3A6B4A 0%, #1C2B1E 100%)',
    loadingText:    isDark ? '#9B99B0' : '#64748B',
    emptyIconBg:    isDark ? 'linear-gradient(135deg, #3D2B72, #251B4E)' : 'linear-gradient(135deg, #3A6B4A, #1C2B1E)',
    emptyText:      isDark ? '#E8E6F0' : '#0F172A',
    emptySubtext:   isDark ? '#9B99B0' : '#64748B',
    suggBorder:     isDark ? '#2D2D42' : '#D5DDD7',
    suggBg:         isDark ? '#1A1A2E' : 'white',
    suggText:       isDark ? '#E8E6F0' : '#1C2B1E',
    suggHoverBorder:isDark ? '#6B5DE7' : '#3A6B4A',
    suggHoverBg:    isDark ? '#252538' : '#EAF0EC',
    typingBubbleBg: isDark ? '#252538' : '#EAF0EC',
    typingDotColor: isDark ? '#A78BFA' : '#3A6B4A',
    typingText:     isDark ? '#9B99B0' : '#64748B',
    inputAreaBorder:isDark ? '#2D2D42' : '#D5DDD7',
    inputBg:        isDark ? '#1A1A2E' : 'white',
    inputBorder:    isDark ? '#2D2D42' : '#D5DDD7',
    inputBorderF:   isDark ? '#7B6EE8' : '#3A6B4A',
    inputText:      isDark ? '#E8E6F0' : '#0F172A',
    sendBtnBg:      isDark ? 'linear-gradient(135deg, #6B5DE7, #4A3FBF)' : 'linear-gradient(135deg, #3A6B4A, #1C2B1E)',
    footerText:     isDark ? '#6B6980' : '#94A3B8',
    sessionsBg:     isDark ? '#12121F' : '#ECEAE4',
    sessionItem:    isDark ? '#1A1A2E' : '#FFFFFF',
    sessionItemBorder: isDark ? '#2D2D42' : '#D5DDD7',
    sessionActive:  isDark ? '#252538' : '#EAF0EC',
    sessionActiveBorder: isDark ? '#7B6EE8' : '#3A6B4A',
  }

  useEffect(() => {
    if (!classId) { setClassData(null); return }
    getToken().then(token => {
      if (token) api.classes.get(token, classId).then(setClassData).catch(() => setClassData(null))
    })
  }, [classId, getToken])

  // Build a deterministic title for the current page context
  const buildSessionTitle = useCallback(() => {
    if (pageContext?.page_type === 'oral_exam') return 'Oral Exam Chat'
    if (classData) return `${classData.name} Chat`
    return 'General Chat'
  }, [pageContext, classData])

  const loadSession = useCallback(async (id: string, token: string) => {
    const conv = await api.agent.getConversation(token, id)
    setConvId(conv.id)
    setMessages(conv.messages ?? [])
  }, [])

  const createSession = useCallback(async (token: string, title?: string) => {
    const conv = await api.agent.createConversation(token, classId ?? undefined, title)
    setConvId(conv.id)
    setMessages([])
    return conv
  }, [classId])

  const refreshSessions = useCallback(async (token: string) => {
    try {
      const list = await api.agent.listConversations(token, classId ?? undefined)
      // Sort newest first
      const sorted = [...list].sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
      setSessions(sorted)
      return sorted
    } catch {
      return []
    }
  }, [classId])

  // Main init: runs when widget opens or forceNewSession fires
  useEffect(() => {
    if (!isOpen) return

    const init = async () => {
      setInitializing(true)
      setShowSessions(false)
      const token = await getToken()
      if (!token) { setInitializing(false); return }

      const sessionList = await refreshSessions(token)

      if (forceNewSession) {
        clearNewSessionFlag()
        const title = buildSessionTitle()
        const conv = await createSession(token, title)
        setSessions(prev => [{ id: conv.id, title: conv.title, updated_at: new Date().toISOString() }, ...prev])
        setInitializing(false)
        return
      }

      // Resume the most recent session if one exists
      if (sessionList.length > 0) {
        try {
          await loadSession(sessionList[0].id, token)
          setInitializing(false)
          return
        } catch { /* fall through to create */ }
      }

      // No sessions yet — create one
      const title = buildSessionTitle()
      const conv = await createSession(token, title)
      setSessions([{ id: conv.id, title: conv.title, updated_at: new Date().toISOString() }])
      setInitializing(false)
    }

    init()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, forceNewSession])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, sending])

  // Adjust drawer height when mobile browser chrome (URL bar) appears/disappears
  useEffect(() => {
    if (!isOpen) return
    const vv = window.visualViewport
    if (!vv) return
    const onResize = () => {
      if (drawerRef.current) {
        drawerRef.current.style.height = vv.height + 'px'
      }
    }
    onResize()
    vv.addEventListener('resize', onResize)
    return () => vv.removeEventListener('resize', onResize)
  }, [isOpen])

  if (!classId) return null

  const buildContext = (): Record<string, string> | undefined => {
    if (!classData || !classId) return undefined
    return {
      class_id:    classId,
      class_name:  classData.name,
      level:       classData.level,
      topic:       classData.topic ?? '',
      description: classData.description ?? '',
    }
  }

  const handleNewSession = async () => {
    const token = await getToken()
    if (!token) return
    setShowSessions(false)
    setInitializing(true)
    const title = buildSessionTitle()
    const conv = await createSession(token, title)
    setSessions(prev => [{ id: conv.id, title: conv.title, updated_at: new Date().toISOString() }, ...prev])
    setInitializing(false)
  }

  const handleSwitchSession = async (id: string) => {
    if (id === convId) { setShowSessions(false); return }
    const token = await getToken()
    if (!token) return
    setShowSessions(false)
    setInitializing(true)
    try {
      await loadSession(id, token)
    } catch { /* ignore */ }
    setInitializing(false)
  }

  const send = async () => {
    const text = input.trim()
    if (!text || sending || !convId) return

    setInput('')
    setSending(true)

    const optimisticUser: AgentMessage = {
      id: crypto.randomUUID(),
      conversation_id: convId,
      role: 'user',
      content: text,
      created_at: new Date().toISOString(),
    }
    setMessages(prev => [...prev, optimisticUser])

    try {
      const token = await getToken()
      if (!token) return
      const { user_message, assistant_message } = await api.agent.chat(
        token, convId, text, buildContext(), effectivePageContext
      )
      setMessages(prev => [
        ...prev.filter(m => m.id !== optimisticUser.id),
        user_message,
        assistant_message,
      ])
      // Refresh session list so updated_at stays current
      refreshSessions(token)
    } catch {
      const errorMsg: AgentMessage = {
        id: crypto.randomUUID(),
        conversation_id: convId,
        role: 'assistant',
        content: '⚠️ Something went wrong. Please try again.',
        created_at: new Date().toISOString(),
      }
      setMessages(prev => [...prev, errorMsg])
    } finally {
      setSending(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() }
  }

  const contextLabel = classData ? `${classData.name} · ${classData.level}` : 'Your teaching assistant'

  const suggestions: string[] = (() => {
    const pt = effectivePageContext?.page_type
    const hasExam = !!effectivePageContext?.resource_id
    if (pt === 'oral_exam' && hasExam) return [
      'Summarize each student\'s scores',
      'Which student struggled most with grammar?',
      'What pronunciation errors were most common?',
      'Give me coaching tips for the weakest student',
    ]
    if (pt === 'oral_exam' && !hasExam) return [
      'How many oral exams does this class have?',
      'List all exams and their status',
      'Which exams are still pending or processing?',
    ]
    if (pt === 'class' && classData) return [
      `How many students are in this class?`,
      `How many oral exams does this class have?`,
      `Warm-up idea for ${classData.topic ?? 'today\'s lesson'}`,
      `Speaking activity for ${classData.level} level`,
      `Suggest a homework assignment on ${classData.topic ?? 'this topic'}`,
    ]
    return [
      'Help me plan an engaging lesson',
      'Give me a fun grammar activity',
      'How do I motivate quiet students?',
    ]
  })()

  if (!isOpen) return null

  const currentSession = sessions.find(s => s.id === convId)

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 z-30" style={{ background: 'rgba(15,23,42,0.25)' }} onClick={close} />

      {/* Drawer */}
      <div ref={drawerRef}
        className="fixed top-0 right-0 z-40 flex flex-col w-full sm:w-[420px]"
        style={{
          height: '100dvh',
          background: T.drawerBg,
          borderLeft: `1px solid ${T.drawerBorder}`,
          boxShadow: T.drawerShadow,
          animation: 'drawerSlideInRight 0.22s ease-out',
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-5 py-4 flex-shrink-0"
          style={{ background: T.headerGrad, borderBottom: '1px solid rgba(255,255,255,0.08)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 flex-shrink-0 rounded-xl flex items-center justify-center" style={{ backgroundColor: 'rgba(255,255,255,0.15)' }}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
            </div>
            <div className="min-w-0">
              <p className="text-white text-sm font-black leading-tight truncate">
                {currentSession?.title ?? 'AI Teaching Assistant'}
              </p>
              <p className="text-xs leading-tight truncate" style={{ color: 'rgba(255,255,255,0.6)' }}>{contextLabel}</p>
            </div>
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            {/* New session button */}
            <button
              onClick={handleNewSession}
              title="New conversation"
              className="w-8 h-8 rounded-lg flex items-center justify-center transition"
              style={{ color: 'rgba(255,255,255,0.5)' }}
              onMouseEnter={e => { e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.1)'; e.currentTarget.style.color = 'white' }}
              onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = 'rgba(255,255,255,0.5)' }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 5v14M5 12h14"/>
              </svg>
            </button>
            {/* Sessions history button */}
            <button
              onClick={() => setShowSessions(v => !v)}
              title="Conversation history"
              className="w-8 h-8 rounded-lg flex items-center justify-center transition"
              style={{ color: showSessions ? 'white' : 'rgba(255,255,255,0.5)', backgroundColor: showSessions ? 'rgba(255,255,255,0.15)' : 'transparent' }}
              onMouseEnter={e => { e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.1)'; e.currentTarget.style.color = 'white' }}
              onMouseLeave={e => { if (!showSessions) { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = 'rgba(255,255,255,0.5)' } }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/>
                <line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>
              </svg>
            </button>
            {/* Close button */}
            <button
              onClick={close}
              className="w-8 h-8 rounded-lg flex items-center justify-center transition"
              style={{ color: 'rgba(255,255,255,0.5)' }}
              onMouseEnter={e => { e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.1)'; e.currentTarget.style.color = 'white' }}
              onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = 'rgba(255,255,255,0.5)' }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>

        {/* Sessions panel */}
        {showSessions && (
          <div className="flex-shrink-0 border-b overflow-y-auto" style={{ maxHeight: '40%', backgroundColor: T.sessionsBg, borderColor: T.drawerBorder }}>
            <div className="px-4 py-3">
              <p className="text-[11px] font-bold uppercase tracking-wider mb-2" style={{ color: T.footerText }}>Conversations</p>
              {sessions.length === 0 ? (
                <p className="text-xs py-2" style={{ color: T.loadingText }}>No conversations yet.</p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {sessions.map(s => (
                    <button
                      key={s.id}
                      onClick={() => handleSwitchSession(s.id)}
                      className="w-full text-left px-3 py-2.5 rounded-xl border text-sm transition-all"
                      style={{
                        backgroundColor: s.id === convId ? T.sessionActive : T.sessionItem,
                        borderColor: s.id === convId ? T.sessionActiveBorder : T.sessionItemBorder,
                        color: T.emptyText,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold truncate text-xs">{s.title}</span>
                        <span className="text-[10px] flex-shrink-0" style={{ color: T.footerText }}>{fmtRelative(s.updated_at)}</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-5 py-5">
          {initializing ? (
            <div className="flex items-center justify-center h-full">
              <p className="text-sm font-semibold" style={{ color: T.loadingText }}>Loading conversation…</p>
            </div>
          ) : messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full gap-5 text-center px-4">
              <div className="w-14 h-14 rounded-2xl flex items-center justify-center" style={{ background: T.emptyIconBg }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
              </div>
              <div>
                <p className="text-sm font-black" style={{ color: T.emptyText }}>
                  {classData ? `Ready to help with ${classData.name}! 👋` : 'Hey there! 👋'}
                </p>
                <p className="text-xs mt-2 leading-relaxed font-semibold" style={{ color: T.emptySubtext }}>
                  {classData
                    ? `I'm here to help make your ${classData.level}${classData.topic ? ` class on ${classData.topic}` : ' class'} the best it can be. Ask me anything!`
                    : "I'm your teaching assistant — ask me about lesson ideas, activities, grammar explanations, or anything else to make your classes great."}
                </p>
              </div>
              <div className="flex flex-col gap-2 w-full">
                <p className="text-xs font-bold text-left mb-0.5" style={{ color: T.emptySubtext }}>Try asking…</p>
                {suggestions.map(s => (
                  <button
                    key={s}
                    onClick={() => setInput(s)}
                    className="text-left text-xs px-3.5 py-2.5 rounded-xl border font-semibold transition-all"
                    style={{ borderColor: T.suggBorder, color: T.suggText, backgroundColor: T.suggBg }}
                    onMouseEnter={e => { e.currentTarget.style.borderColor = T.suggHoverBorder; e.currentTarget.style.backgroundColor = T.suggHoverBg }}
                    onMouseLeave={e => { e.currentTarget.style.borderColor = T.suggBorder; e.currentTarget.style.backgroundColor = T.suggBg }}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messages.map(msg => (
                <MessageBubble key={msg.id} msg={msg} isDark={isDark} />
              ))}
              {sending && (
                <div className="flex justify-start mb-3 items-center gap-2">
                  <div className="rounded-2xl rounded-tl-sm" style={{ backgroundColor: T.typingBubbleBg }}>
                    <TypingDots dotColor={T.typingDotColor} />
                  </div>
                  <span className="text-xs font-semibold" style={{ color: T.typingText }}>Thinking…</span>
                </div>
              )}
              <div ref={messagesEndRef} />
            </>
          )}
        </div>

        {/* Context-aware quick prompts — always visible */}
        <div
          className="flex-shrink-0 px-4 pt-3 pb-1"
          style={{ borderTop: `1px solid ${T.inputAreaBorder}` }}
        >
          <p className="text-[10px] font-bold uppercase tracking-wider mb-1.5" style={{ color: T.footerText }}>Try asking…</p>
          <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
            {suggestions.map(s => (
              <button
                key={s}
                onClick={() => setInput(s)}
                className="flex-shrink-0 text-xs px-3 py-1.5 rounded-full border font-semibold transition-all whitespace-nowrap"
                style={{ borderColor: T.suggBorder, color: T.suggText, backgroundColor: T.suggBg }}
                onMouseEnter={e => { e.currentTarget.style.borderColor = T.suggHoverBorder; e.currentTarget.style.backgroundColor = T.suggHoverBg }}
                onMouseLeave={e => { e.currentTarget.style.borderColor = T.suggBorder; e.currentTarget.style.backgroundColor = T.suggBg }}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {/* Input row */}
        <div className="flex flex-col gap-2 px-4 pt-3 flex-shrink-0" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
          <div className="flex items-end gap-2">
            <textarea
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={classData ? `Ask something about ${classData.name}…` : 'Ask your teaching assistant…'}
              rows={1}
              disabled={sending || initializing}
              className="flex-1 resize-none rounded-xl px-3 py-2.5 text-sm leading-relaxed outline-none transition disabled:opacity-50 font-semibold"
              style={{
                border: `1.5px solid ${T.inputBorder}`,
                backgroundColor: T.inputBg,
                color: T.inputText,
                maxHeight: '120px',
                overflowY: 'auto',
              }}
              onFocus={e => (e.target.style.borderColor = T.inputBorderF)}
              onBlur={e => (e.target.style.borderColor = T.inputBorder)}
              onInput={e => {
                const el = e.currentTarget
                el.style.height = 'auto'
                el.style.height = Math.min(el.scrollHeight, 120) + 'px'
              }}
            />
            <button
              onClick={send}
              disabled={!input.trim() || sending || initializing}
              className="w-9 h-9 flex-shrink-0 rounded-xl flex items-center justify-center disabled:opacity-40 transition hover:opacity-90 active:scale-95"
              style={{ background: T.sendBtnBg }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="22" y1="2" x2="11" y2="13" /><polygon points="22 2 15 22 11 13 2 9 22 2" />
              </svg>
            </button>
          </div>
          <p className="text-xs text-center font-semibold" style={{ color: T.footerText }}>Enter to send · Shift+Enter for new line</p>
        </div>
      </div>
    </>
  )
}
