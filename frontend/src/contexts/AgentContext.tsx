import { createContext, useContext, useState } from 'react'

export interface PageContext {
  page_type: 'general' | 'class' | 'oral_exam'
  resource_id?: string
}

interface AgentContextValue {
  isOpen: boolean
  toggle: () => void
  close: () => void
  open: () => void
  pageContext: PageContext | null
  setPageContext: React.Dispatch<React.SetStateAction<PageContext | null>>
  forceNewSession: boolean
  triggerNewSession: () => void
  clearNewSessionFlag: () => void
}

const AgentContext = createContext<AgentContextValue>({
  isOpen: false,
  toggle: () => {},
  close: () => {},
  open: () => {},
  pageContext: null,
  setPageContext: () => {},
  forceNewSession: false,
  triggerNewSession: () => {},
  clearNewSessionFlag: () => {},
})

export function AgentProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false)
  const [pageContext, setPageContext] = useState<PageContext | null>(null)
  const [forceNewSession, setForceNewSession] = useState(false)
  return (
    <AgentContext.Provider
      value={{
        isOpen,
        toggle: () => setIsOpen(o => !o),
        open: () => setIsOpen(true),
        close: () => {
          setIsOpen(false)
        },
        pageContext,
        setPageContext,
        forceNewSession,
        triggerNewSession: () => setForceNewSession(true),
        clearNewSessionFlag: () => setForceNewSession(false),
      }}
    >
      {children}
    </AgentContext.Provider>
  )
}

export const useAgent = () => useContext(AgentContext)
