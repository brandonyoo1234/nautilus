import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cloud,
  Code2,
  Copy,
  ExternalLink,
  FileCode2,
  FolderGit2,
  Home,
  Info,
  Layers3,
  LoaderCircle,
  LockKeyhole,
  MessageSquare,
  MonitorUp,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  TestTube2,
  X,
  Zap,
} from 'lucide-react'

type Page = 'home' | 'tasks' | 'settings'
type LiveStatus = 'queued' | 'working' | 'ready' | 'accepted' | 'failed'
type ConnectionPhase = 'checking' | 'unpaired' | 'connected' | 'unavailable'
type ProductMode = 'welcome' | 'live' | 'demo'

type LiveFile = {
  path: string
  additions: number
  deletions: number
  patch?: string
}

type LiveCheck = {
  name: string
  status: string
}

type LiveTask = {
  id: string
  title: string
  status: LiveStatus
  project: string
  createdAt: string
  updatedAt: string
  execution?: 'cloud' | 'companion'
  summary?: string | string[]
  url?: string
  files?: LiveFile[]
  checks?: LiveCheck[]
  technical?: {
    workflowUrl?: string
    branch?: string
    pullNumber?: number
    localBranch?: string
  }
}

type SessionState = {
  phase: ConnectionPhase
  project?: string
  message?: string
}

type CloudAuthState = {
  loading: boolean
  signedIn: boolean
  user?: { login: string; userId: number }
  workspace?: { owner: string; repo: string }
}

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const TOKEN_KEY = 'nautilus-access-token'

const sampleTasks: LiveTask[] = [
  {
    id: 'sample-ready',
    title: 'Fix the checkout bar on small screens',
    status: 'ready',
    project: 'Sample Storefront',
    createdAt: new Date(Date.now() - 1000 * 60 * 28).toISOString(),
    updatedAt: new Date(Date.now() - 1000 * 60 * 8).toISOString(),
    summary: [
      'Stopped the checkout button from covering content on small screens.',
      'Kept the tablet and desktop layouts unchanged.',
      'Added a check so the problem does not return unnoticed.',
    ],
    checks: [
      { name: 'Small-screen checkout', status: 'passed' },
      { name: 'Existing tests', status: 'passed' },
      { name: 'Code quality', status: 'passed' },
    ],
    files: [
      {
        path: 'src/checkout/CheckoutBar.tsx',
        additions: 18,
        deletions: 7,
        patch: '  const safeArea = useSafeAreaInsets()\n- const bottomOffset = 16\n+ const bottomOffset = Math.max(safeArea.bottom, 16)\n  return <CheckoutBar bottom={bottomOffset} />',
      },
      {
        path: 'tests/checkout.mobile.spec.ts',
        additions: 34,
        deletions: 0,
        patch: '+ test("keeps the checkout action above the safe area", async () => {\n+   await page.setViewportSize({ width: 390, height: 844 })\n+   await expect(checkoutAction).toBeVisible()\n+ })',
      },
    ],
    technical: { branch: 'nautilus/mobile-checkout', workflowUrl: '#' },
  },
  {
    id: 'sample-accepted',
    title: 'Make image loading more resilient',
    status: 'accepted',
    project: 'Sample Storefront',
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 25).toISOString(),
    updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(),
    summary: 'Added a useful fallback and retry behavior when product images fail to load.',
    checks: [{ name: 'Image loading behavior', status: 'passed' }],
    technical: { branch: 'nautilus/image-retry', pullNumber: 42 },
  },
]

function readInitialToken() {
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const pairedToken = hash.get('pair')?.trim()
  if (pairedToken) {
    window.localStorage.setItem(TOKEN_KEY, pairedToken)
    hash.delete('pair')
    const nextHash = hash.toString()
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${nextHash ? `#${nextHash}` : ''}`)
    return pairedToken
  }
  return window.localStorage.getItem(TOKEN_KEY)?.trim() || null
}

async function apiRequest<T>(path: string, token?: string | null, options?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...options,
    headers: {
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options?.body ? { 'Content-Type': 'application/json' } : {}),
      ...options?.headers,
    },
  })
  if (!response.ok) throw new Error(`Request failed (${response.status})`)
  const contentType = response.headers.get('content-type') ?? ''
  if (!contentType.includes('application/json')) throw new Error('Nautilus API is not configured')
  return response.json() as Promise<T>
}

function apiOptions(localMode: boolean, options?: RequestInit): RequestInit {
  return { ...options, headers: { ...(options?.headers || {}), ...(localMode ? { 'X-Nautilus-Local-Mode': '1' } : {}) } }
}

function createLocalPairingToken() {
  if (crypto.randomUUID) return `local_${crypto.randomUUID().replaceAll('-', '')}`
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  return `local_${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`
}

function NautilusMark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" aria-hidden="true" className="brand-mark">
      <defs>
        <linearGradient id={`mark-bg-${size}`} x1="12" y1="8" x2="80" y2="88" gradientUnits="userSpaceOnUse">
          <stop stopColor="#143B42" />
          <stop offset="1" stopColor="#071A20" />
        </linearGradient>
        <linearGradient id={`mark-line-${size}`} x1="21" y1="18" x2="76" y2="76" gradientUnits="userSpaceOnUse">
          <stop stopColor="#B6FFF0" />
          <stop offset=".55" stopColor="#62E6C4" />
          <stop offset="1" stopColor="#EAA67A" />
        </linearGradient>
      </defs>
      <rect width="96" height="96" rx="28" fill={`url(#mark-bg-${size})`} />
      <path
        d="M48 19c-17 0-30 13-30 29s13 29 30 29c15 0 27-10 27-24 0-13-10-23-23-23-11 0-20 8-20 19 0 9 7 16 16 16 8 0 14-6 14-13 0-6-5-11-11-11-5 0-9 4-9 9 0 4 3 7 7 7 3 0 6-2 6-5"
        fill="none"
        stroke={`url(#mark-line-${size})`}
        strokeWidth="6"
        strokeLinecap="round"
      />
      <circle cx="54" cy="49" r="3.5" fill="#FFD0B6" />
    </svg>
  )
}

function useDialogFocus(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    const dialog = ref.current
    dialog?.querySelector<HTMLElement>('input, button, textarea, [href]')?.focus()
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
      if (event.key !== 'Tab' || !dialog) return
      const focusable = [...dialog.querySelectorAll<HTMLElement>('input, button, textarea, [href], summary')].filter((item) => !item.hasAttribute('disabled'))
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('keydown', handleKey)
      previous?.focus()
    }
  }, [onClose, open])
  return ref
}

function App() {
  const [page, setPage] = useState<Page>('home')
  const [accessToken, setAccessToken] = useState<string | null>(() => readInitialToken())
  const [session, setSession] = useState<SessionState>({ phase: 'checking' })
  const [cloudAuth, setCloudAuth] = useState<CloudAuthState>({ loading: true, signedIn: false })
  const [cloudReady, setCloudReady] = useState(false)
  const [cloudProvider, setCloudProvider] = useState('openai-codex')
  const [demoMode, setDemoMode] = useState(false)
  const [liveTasks, setLiveTasks] = useState<LiveTask[]>([])
  const [demoTasks, setDemoTasks] = useState<LiveTask[]>(sampleTasks)
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const [tasksLoading, setTasksLoading] = useState(false)
  const [tasksError, setTasksError] = useState<string | null>(null)
  const [pairOpen, setPairOpen] = useState(false)
  const [acceptTask, setAcceptTask] = useState<LiveTask | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  const [notifications, setNotifications] = useState(() => typeof Notification !== 'undefined' && Notification.permission === 'granted')
  const previousStatuses = useRef<Record<string, LiveStatus>>({})

  const mode: ProductMode = demoMode ? 'demo' : (session.phase === 'connected' || cloudReady) ? 'live' : 'welcome'
  const tasks = mode === 'demo' ? demoTasks : liveTasks
  const selectedTask = selectedTaskId ? tasks.find((task) => task.id === selectedTaskId) : undefined
  const project = mode === 'demo' ? 'Sample Storefront' : session.project || (cloudAuth.workspace ? `${cloudAuth.workspace.owner}/${cloudAuth.workspace.repo}` : undefined)

  const verifySession = useCallback(async (token: string | null) => {
    if (!token) {
      setSession({ phase: 'unpaired' })
      return false
    }
    setSession({ phase: 'checking' })
    try {
      const result = await apiRequest<{ connected: boolean; project: string }>('/api/session', token)
      if (!result.connected) {
        setSession({ phase: 'unpaired', message: 'This pairing code is not connected to a project yet.' })
        return false
      }
      setSession({ phase: 'connected', project: result.project || 'Connected project' })
      setDemoMode(false)
      return true
    } catch {
      setSession({ phase: 'unavailable', message: 'The Nautilus service could not be reached. You can still explore the demo.' })
      return false
    }
  }, [])

  useEffect(() => {
    void verifySession(accessToken)
  }, [accessToken, verifySession])

  useEffect(() => {
    let cancelled = false
    fetch('/api/auth-me', { headers: { Accept: 'application/json' } })
      .then((response) => response.ok ? response.json() as Promise<{ signedIn: boolean; user?: CloudAuthState['user']; workspace?: CloudAuthState['workspace'] }> : Promise.reject(new Error('auth unavailable')))
      .then((result) => { if (!cancelled) setCloudAuth({ loading: false, signedIn: result.signedIn, user: result.user, workspace: result.workspace }) })
      .catch(() => { if (!cancelled) setCloudAuth({ loading: false, signedIn: false }) })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    const handleInstallPrompt = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', handleInstallPrompt)
    return () => window.removeEventListener('beforeinstallprompt', handleInstallPrompt)
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 3600)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (mode !== 'demo') return
    const working = demoTasks.filter((task) => task.status === 'queued' || task.status === 'working')
    if (!working.length) return
    const timers = working.map((task) => window.setTimeout(() => {
      setDemoTasks((current) => current.map((item) => item.id === task.id ? {
        ...item,
        status: 'ready',
        updatedAt: new Date().toISOString(),
        summary: [
          'Made the requested change in the sample project.',
          'Kept unrelated parts of the project unchanged.',
          'Checked the update and prepared it for your review.',
        ],
        checks: [{ name: 'Requested behavior', status: 'passed' }, { name: 'Existing checks', status: 'passed' }],
        files: sampleTasks[0].files,
        technical: { branch: `nautilus/${item.id.slice(-6)}` },
      } : item))
      setToast('Your demo update is ready to review.')
    }, 6500))
    return () => timers.forEach(window.clearTimeout)
  }, [demoTasks, mode])

  useEffect(() => {
    if (mode !== 'live' || !accessToken) return
    let cancelled = false
    const poll = async (showLoading = false) => {
      if (showLoading) setTasksLoading(true)
      try {
        const result = await apiRequest<{ tasks: LiveTask[] }>('/api/tasks', accessToken, apiOptions(Boolean(accessToken && !cloudReady)))
        if (cancelled) return
        const nextTasks = result.tasks ?? []
        const oldStatuses = previousStatuses.current
        if (notifications && typeof Notification !== 'undefined') {
          nextTasks.forEach((task) => {
            const previous = oldStatuses[task.id]
            if (previous && previous !== task.status && (task.status === 'ready' || task.status === 'failed')) {
              new Notification(task.status === 'ready' ? 'Nautilus update ready' : 'Nautilus task needs attention', { body: task.title, icon: '/nautilus-mark.svg' })
            }
          })
        }
        previousStatuses.current = Object.fromEntries(nextTasks.map((task) => [task.id, task.status]))
        setLiveTasks(nextTasks)
        setTasksError(null)
        if (selectedTaskId) {
          const detail = await apiRequest<{ task: LiveTask }>(`/api/task?id=${encodeURIComponent(selectedTaskId)}`, accessToken, apiOptions(Boolean(accessToken && !cloudReady)))
          if (!cancelled) setLiveTasks((current) => upsertTask(current, detail.task))
        }
      } catch {
        if (!cancelled) setTasksError('Could not refresh tasks. Nautilus will keep trying.')
      } finally {
        if (!cancelled) setTasksLoading(false)
      }
    }
    void poll(true)
    const timer = window.setInterval(() => void poll(false), 5000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [accessToken, cloudReady, mode, selectedTaskId, notifications])

  const navigate = (next: Page) => {
    setPage(next)
    setSelectedTaskId(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const openTask = (id: string) => {
    setSelectedTaskId(id)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const pairDevice = async (token: string) => {
    const cleaned = token.trim()
    if (!cleaned) return false
    window.localStorage.setItem(TOKEN_KEY, cleaned)
    setAccessToken(cleaned)
    return verifySession(cleaned)
  }

  const disconnect = () => {
    window.localStorage.removeItem(TOKEN_KEY)
    setAccessToken(null)
    setLiveTasks([])
    setSelectedTaskId(null)
    setDemoMode(false)
    setSession({ phase: 'unpaired' })
    navigate('home')
    setToast('This device is no longer paired.')
  }

  const startTask = async (instructions: string, success?: string, avoid?: string, execution: 'cloud' | 'companion' = 'cloud') => {
    const title = makeTaskTitle(instructions)
    if (mode === 'demo') {
      const task: LiveTask = {
        id: `demo-${Date.now()}`,
        title,
        status: 'working',
        project: 'Sample Storefront',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        summary: success ? `Working toward: ${success}` : undefined,
      }
      setDemoTasks((current) => [task, ...current])
      openTask(task.id)
      setToast('Demo task started. Nothing outside this browser will change.')
      return
    }
    if (mode !== 'live' || (!accessToken && !cloudReady)) {
      setPairOpen(true)
      return
    }
    if (execution === 'companion' && !accessToken) throw new Error('Connect your computer first.')
    const body = { title, instructions, execution, ...(success ? { success } : {}), ...(avoid ? { avoid } : {}), ...(cloudReady ? { provider: cloudProvider } : {}) }
    const result = await apiRequest<{ task: LiveTask }>('/api/tasks', accessToken, apiOptions(execution === 'companion', { method: 'POST', body: JSON.stringify(body) }))
    setLiveTasks((current) => upsertTask(current, result.task))
    openTask(result.task.id)
    setToast(execution === 'companion' ? 'Sent to your connected computer. Keep it awake while Claude works.' : 'Task started. You can close this device and come back later.')
  }

  const confirmAccept = async (task: LiveTask) => {
    if (mode === 'demo') {
      const accepted = { ...task, status: 'accepted' as const, updatedAt: new Date().toISOString() }
      setDemoTasks((current) => upsertTask(current, accepted))
      setAcceptTask(null)
      setToast('Demo update accepted. Nothing was sent anywhere.')
      return
    }
    if (!accessToken && !cloudReady) throw new Error('Connect a workspace before accepting an update.')
    const result = await apiRequest<{ task: LiveTask }>('/api/accept', accessToken, apiOptions(task.execution === 'companion', { method: 'POST', body: JSON.stringify({ id: task.id }) }))
    setLiveTasks((current) => upsertTask(current, result.task))
    setAcceptTask(null)
    setToast('Update accepted and sent for final approval.')
  }

  const confirmRollback = async (task: LiveTask) => {
    if (mode !== 'live' || task.execution !== 'companion' || !accessToken || !window.confirm('Roll back the last approved companion change?')) return
    try {
      const result = await apiRequest<{ record: LiveTask }>('/api/companion', accessToken, { method: 'POST', body: JSON.stringify({ type: 'rollback', id: task.id }) })
      setLiveTasks((current) => upsertTask(current, result.record))
      setToast('Rollback sent to your companion.')
    } catch { setToast('Nautilus could not start the rollback.') }
  }

  const enableNotifications = async () => {
    if (typeof Notification === 'undefined') { setToast('This browser does not support notifications.'); return }
    const permission = await Notification.requestPermission()
    setNotifications(permission === 'granted')
    setToast(permission === 'granted' ? 'Notifications enabled.' : 'Notifications remain off.')
  }

  const handleInstall = async () => {
    if (!installPrompt) {
      setToast('Use your browser menu and choose “Add to Home Screen.”')
      return
    }
    await installPrompt.prompt()
    const choice = await installPrompt.userChoice
    setInstallPrompt(null)
    setToast(choice.outcome === 'accepted' ? 'Nautilus was added to your home screen.' : 'You can install Nautilus anytime.')
  }

  const attentionCount = tasks.filter((task) => task.status === 'ready').length

  return (
    <div className="app-shell">
      <Sidebar
        page={page}
        mode={mode}
        project={project}
        attentionCount={attentionCount}
        onNavigate={navigate}
        onPair={() => setPairOpen(true)}
        onInstall={handleInstall}
      />
      <MobileHeader mode={mode} project={project} onPair={() => setPairOpen(true)} />

      <main className="main-content">
        {selectedTask ? (
          <TaskDetail
            task={selectedTask}
            mode={mode}
            onBack={() => setSelectedTaskId(null)}
            onAccept={() => setAcceptTask(selectedTask)}
            onRollback={() => void confirmRollback(selectedTask)}
            onStartAnother={() => { setSelectedTaskId(null); setPage('home') }}
          />
        ) : page === 'home' ? (
          cloudAuth.signedIn && !cloudAuth.workspace && !demoMode ? (
            <CloudSetupPage onConnected={(workspace) => { setCloudAuth((current) => ({ ...current, workspace })); setToast(`Connected ${workspace.repo}.`); window.location.reload() }} onSignOut={async () => { await fetch('/api/auth-logout', { method: 'POST' }); setCloudAuth({ loading: false, signedIn: false }); }} />
          ) : cloudAuth.signedIn && cloudAuth.workspace && !cloudReady && !demoMode ? (
            <CloudAgentSetupPage workspace={cloudAuth.workspace} onReady={(provider) => { setCloudProvider(provider); setCloudReady(true) }} onSignOut={async () => { await fetch('/api/auth-logout', { method: 'POST' }); setCloudReady(false); setCloudAuth({ loading: false, signedIn: false }); }} />
          ) :
          mode === 'welcome' ? (
            <WelcomePage
              session={session}
              onPair={() => setPairOpen(true)}
              onSignIn={() => { window.location.href = '/api/auth-github-start' }}
              onDemo={() => { setDemoMode(true); setSession((current) => current.phase === 'checking' ? { phase: 'unpaired' } : current) }}
            />
          ) : (
            <WorkspaceHome
              mode={mode}
              project={project ?? 'Connected project'}
              cloudWorkspace={cloudAuth.workspace}
              cloudProvider={cloudProvider}
              tasks={tasks}
              loading={tasksLoading}
              error={tasksError}
              companionAvailable={Boolean(accessToken)}
              onStart={startTask}
              onOpenTask={openTask}
              onViewTasks={() => navigate('tasks')}
              onLeaveDemo={() => setDemoMode(false)}
            />
          )
        ) : page === 'tasks' ? (
          <TasksPage mode={mode} tasks={tasks} loading={tasksLoading} error={tasksError} onOpenTask={openTask} onPair={() => setPairOpen(true)} />
        ) : (
          <SettingsPage mode={mode} session={session} project={project} companionAvailable={Boolean(accessToken)} onPair={() => setPairOpen(true)} onDisconnect={disconnect} onInstall={handleInstall} notifications={notifications} onEnableNotifications={enableNotifications} onLeaveDemo={() => setDemoMode(false)} />
        )}
      </main>

      <MobileNav page={page} attentionCount={attentionCount} onNavigate={navigate} />
      {pairOpen && <PairModal session={session} onClose={() => setPairOpen(false)} onPair={pairDevice} onCreateLocal={async () => { const token = createLocalPairingToken(); const connected = await pairDevice(token); return connected ? token : null }} onDemo={() => { setPairOpen(false); setDemoMode(true) }} />}
      {acceptTask && <AcceptUpdateModal task={acceptTask} mode={mode} onClose={() => setAcceptTask(null)} onAccept={() => confirmAccept(acceptTask)} />}
      {toast && <div className="toast" role="status" aria-live="polite"><CheckCircle2 size={18} /><span>{toast}</span></div>}
    </div>
  )
}

function Sidebar({ page, mode, project, attentionCount, onNavigate, onPair, onInstall }: { page: Page; mode: ProductMode; project?: string; attentionCount: number; onNavigate: (page: Page) => void; onPair: () => void; onInstall: () => void }) {
  return (
    <aside className="sidebar">
      <button className="brand" onClick={() => onNavigate('home')} aria-label="Nautilus home"><NautilusMark /><span>Nautilus</span></button>
      <ModeBadge mode={mode} />
      <nav className="side-nav" aria-label="Main navigation">
        <NavButton active={page === 'home'} icon={<Home size={19} />} label="Home" onClick={() => onNavigate('home')} />
        <NavButton active={page === 'tasks'} icon={<Activity size={19} />} label="Tasks" count={attentionCount} onClick={() => onNavigate('tasks')} />
        <NavButton active={page === 'settings'} icon={<Settings size={19} />} label="Settings" onClick={() => onNavigate('settings')} />
      </nav>
      <div className="sidebar-spacer" />
      <button className={`project-mini mode-${mode}`} onClick={mode === 'live' ? () => onNavigate('settings') : onPair}>
        <span className="project-mini-icon">{mode === 'live' ? <FolderGit2 size={18} /> : mode === 'demo' ? <Sparkles size={18} /> : <Cloud size={18} />}</span>
        <span><small>{mode === 'live' ? 'Connected devices' : mode === 'demo' ? 'Sample project' : 'No computer connected'}</small><strong>{project ?? 'Connect your computer'}</strong></span>
        <ChevronRight size={17} />
      </button>
      <button className="install-button" onClick={onInstall}><Zap size={16} /> Install Nautilus</button>
      <p className="sidebar-footnote">Works as an app on your phone or browser</p>
    </aside>
  )
}

function ModeBadge({ mode }: { mode: ProductMode }) {
  return <span className={`mode-badge mode-badge-${mode}`}><span />{mode === 'live' ? 'Connected' : mode === 'demo' ? 'Demo' : 'Not paired'}</span>
}

function NavButton({ active, icon, label, count, onClick }: { active: boolean; icon: ReactNode; label: string; count?: number; onClick: () => void }) {
  return <button className={`nav-button ${active ? 'active' : ''}`} onClick={onClick} aria-current={active ? 'page' : undefined}>{icon}<span>{label}</span>{count ? <small>{count}</small> : null}</button>
}

function MobileHeader({ mode, project, onPair }: { mode: ProductMode; project?: string; onPair: () => void }) {
  return (
    <header className="mobile-header">
      <div className="mobile-brand"><NautilusMark size={34} /><span>Nautilus</span></div>
      <button className={`mobile-project mode-${mode}`} onClick={onPair}><span className="status-dot" />{mode === 'live' ? project : mode === 'demo' ? 'Demo' : 'Connect computer'}</button>
    </header>
  )
}

function MobileNav({ page, attentionCount, onNavigate }: { page: Page; attentionCount: number; onNavigate: (page: Page) => void }) {
  return (
    <nav className="mobile-nav" aria-label="Mobile navigation">
      <button className={page === 'home' ? 'active' : ''} onClick={() => onNavigate('home')} aria-current={page === 'home' ? 'page' : undefined}><Home size={20} /><span>Home</span></button>
      <button className={page === 'tasks' ? 'active' : ''} onClick={() => onNavigate('tasks')} aria-current={page === 'tasks' ? 'page' : undefined}><Activity size={20} /><span>Tasks</span>{attentionCount > 0 && <i>{attentionCount}</i>}</button>
      <button className={page === 'settings' ? 'active' : ''} onClick={() => onNavigate('settings')} aria-current={page === 'settings' ? 'page' : undefined}><Settings size={20} /><span>Settings</span></button>
    </nav>
  )
}

function WelcomePage({ session, onPair, onSignIn, onDemo }: { session: SessionState; onPair: () => void; onSignIn: () => void; onDemo: () => void }) {
  const authError = new URLSearchParams(window.location.search).get('auth_error')
  return (
    <div className="page welcome-page">
      <section className="welcome-hero">
        <img src="/nautilus-hero-v2.png" alt="A luminous nautilus shell formed from deep-ocean currents" />
        <div className="welcome-scrim" />
        <div className="welcome-copy">
          <span className="eyebrow">Your agents. Your code. Anywhere.</span>
          <h1>Ship the next change from your phone.</h1>
          <p>Nautilus gives Claude, Codex, and your other coding agents a safe inbox for real project work. Send a plain-English request from your phone; a cloud runner prepares the change while your computer stays completely off.</p>
          <div className="welcome-actions">
            <button className="primary-button" onClick={onSignIn}>Connect a workspace <ArrowRight size={17} /></button>
            <button className="ghost-button" onClick={onPair}>Connect a local folder</button>
            <button className="ghost-button" onClick={onDemo}>Explore demo</button>
          </div>
          <p className="welcome-note"><ShieldCheck size={14} /> Review every change before it touches your project. Bring your own agent account or API key.</p>
          {(session.message || authError === 'github_not_configured') && <div className="welcome-message"><Info size={16} /><span>{authError === 'github_not_configured' ? 'GitHub sign-in still needs to be connected by the Nautilus owner.' : session.message}</span></div>}
        </div>
          <div className="welcome-laptop"><Cloud size={15} /> Run from the cloud · computer can stay off</div>
      </section>

      <JourneyStrip connected={false} />

      <section className="plain-explainer">
        <div><ShieldCheck size={21} /><span><strong>Review before ship</strong><small>See the diff, checks, and summary before approval.</small></span></div>
        <div><Cloud size={21} /><span><strong>Use your own agent</strong><small>Claude, Codex, API keys, or any local CLI.</small></span></div>
        <div><Code2 size={21} /><span><strong>Made for real projects</strong><small>Branches, tests, rollback, and a clean handoff.</small></span></div>
      </section>
      <section className="pricing-strip">
        <div><span className="eyebrow">Start free</span><h2>Try the workflow before you commit.</h2><p>Bring your own Claude, Codex, or API access. Nautilus stays lightweight; you pay providers directly.</p></div>
        <div className="pricing-points"><span><Check size={15} /> Free PWA</span><span><Check size={15} /> Your provider account</span><span><Check size={15} /> No surprise model markup</span></div>
      </section>
      <footer className="legal-links"><span>Private beta · bring your own provider credentials</span><span><a href="/privacy.html">Privacy</a><a href="/terms.html">Terms</a><a href="/security.html">Security</a></span></footer>
    </div>
  )
}

function CloudSetupPage({ onConnected, onSignOut }: { onConnected: (workspace: { owner: string; repo: string }) => void; onSignOut: () => Promise<void> }) {
  const [repositories, setRepositories] = useState<Array<{ name: string; fullName: string; private: boolean; owner: string }>>([])
  const [selected, setSelected] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    fetch('/api/workspaces', { headers: { Accept: 'application/json' } })
      .then((response) => response.ok ? response.json() as Promise<{ repositories: typeof repositories }> : Promise.reject(new Error('Could not load repositories.')))
      .then((result) => { setRepositories(result.repositories ?? []); setLoading(false) })
      .catch((reason: Error) => { setError(reason.message); setLoading(false) })
  }, [])
  const connect = async () => {
    const repo = repositories.find((item) => item.fullName === selected)
    if (!repo || saving) return
    setSaving(true)
    try {
      const response = await fetch('/api/workspaces', { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify({ owner: repo.owner, repo: repo.name }) })
      if (!response.ok) throw new Error('That project could not be connected.')
      onConnected({ owner: repo.owner, repo: repo.name })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'That project could not be connected.')
    } finally {
      setSaving(false)
    }
  }
  return <div className="page setup-page">
    <section className="setup-card">
      <div className="setup-progress" aria-label="Setup step 1 of 2"><span className="is-active"><b>1</b><small>Project</small></span><i /><span><b>2</b><small>Agent</small></span></div>
      <span className="eyebrow">Step 1 of 2 · project</span>
      <h1>Choose where to work.</h1>
      <p>Pick the project Nautilus should work on remotely. Your computer can stay completely off because the cloud runner uses the latest pushed copy.</p>
      <div className="setup-mode-callout"><Cloud size={18} /><span><strong>Cloud-first setup</strong><small>Prompt from your phone. Run in the cloud. Review before anything ships.</small></span></div>
      <label className="setup-label" htmlFor="repo-select">Project repository</label>
      <select id="repo-select" value={selected} onChange={(event) => setSelected(event.target.value)} disabled={loading || saving}>
        <option value="">{loading ? 'Loading your repositories…' : repositories.length ? 'Choose a repository' : 'No repositories found'}</option>
        {repositories.map((repo) => <option key={repo.fullName} value={repo.fullName}>{repo.fullName}{repo.private ? ' · private' : ''}</option>)}
      </select>
      {error && <div className="setup-error"><AlertCircle size={16} />{error}</div>}
      <button className="primary-button setup-submit" onClick={connect} disabled={!selected || saving}>{saving ? 'Connecting your project…' : 'Continue to agent setup'} <ArrowRight size={17} /></button>
      <div className="setup-provider-note"><Sparkles size={17} /><span><strong>Next: choose your coding agent</strong><small>Codex and Claude connections are kept per workspace and never use someone else’s account.</small></span></div>
      <button className="text-button" onClick={() => void onSignOut()}>Sign out</button>
    </section>
  </div>
}

function CloudAgentSetupPage({ workspace, onReady, onSignOut }: { workspace: { owner: string; repo: string }; onReady: (provider: string) => void; onSignOut: () => Promise<void> }) {
  const [providers, setProviders] = useState<Array<{ id: string; name: string; configured: boolean; available: boolean; note?: string; accountAvailable?: boolean; accountNote?: string }>>([])
  const [provider, setProvider] = useState('openai-codex')
  const [credentialType, setCredentialType] = useState<'api-key' | 'codex-access-token'>('api-key')
  const [apiKey, setApiKey] = useState('')
  const [baseUrl, setBaseUrl] = useState('')
  const [customModel, setCustomModel] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [installing, setInstalling] = useState(false)
  const refresh = useCallback(() => fetch('/api/providers', { headers: { Accept: 'application/json' } }).then((response) => response.json() as Promise<{ providers: typeof providers }>).then((result) => { setProviders(result.providers ?? []); setLoading(false) }).catch(() => setLoading(false)), [])
  useEffect(() => { void refresh() }, [refresh])
  const selected = providers.find((item) => item.id === provider)
  const save = async () => {
    if (saving || !apiKey.trim()) return
    setSaving(true); setMessage(null)
    try {
      const response = await fetch('/api/providers', { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify({ provider, credentialType, apiKey, ...(provider === 'openai-compatible' ? { baseUrl, model: customModel } : {}) }) })
      const result = await response.json() as { error?: string }
      if (!response.ok) throw new Error(result.error || 'Could not connect that provider.')
      setApiKey(''); await refresh()
      const installed = await install()
      if (installed) { setMessage('You’re ready. Opening your prompt space…'); onReady(provider) }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not connect that provider.')
    } finally { setSaving(false) }
  }
  const install = async () => {
    setInstalling(true); setMessage(null)
    try { const response = await fetch('/api/workspaces-install', { method: 'POST', headers: { Accept: 'application/json' } }); const result = await response.json() as { error?: string }; if (!response.ok) throw new Error(result.error || 'Could not install the workflows.'); setMessage('Nautilus workflows installed.'); return true }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not install the workflows.'); return false }
    finally { setInstalling(false) }
  }
  return <div className="page setup-page">
    <section className="setup-card">
      <div className="setup-progress" aria-label="Setup step 2 of 2"><span className="is-done"><b>✓</b><small>Project</small></span><i className="is-done" /><span className="is-active"><b>2</b><small>Agent</small></span></div>
      <span className="eyebrow">Step 2 of 2 · agent</span>
      <h1>{workspace.repo}</h1>
      <p>Choose the agent that will work in the cloud. Your computer can stay off; Nautilus keeps every change reviewable before it reaches the project.</p>
      <div className="setup-mode-callout"><ShieldCheck size={18} /><span><strong>Private by design</strong><small>Your credential is stored as an encrypted repository secret and only exposed during the isolated run.</small></span></div>
      <label className="setup-label" htmlFor="provider-select">Coding agent</label>
      <select id="provider-select" value={provider} onChange={(event) => { setProvider(event.target.value); setCredentialType('api-key'); setApiKey(''); setBaseUrl(''); setCustomModel('') }} disabled={saving || loading}>
        {providers.map((item) => <option key={item.id} value={item.id}>{item.name}{item.available ? '' : ' · adapter next'}</option>)}
      </select>
      <div className="setup-provider-note"><Info size={17} /><span><strong>Cloud connection</strong><small>This key is stored as an encrypted repository secret and is only available inside the isolated agent run.</small></span></div>
      {selected?.accountAvailable && <div className="setup-choice" role="group" aria-label="Credential type"><button type="button" className={credentialType === 'api-key' ? 'selected' : ''} onClick={() => setCredentialType('api-key')}>API key</button><button type="button" className={credentialType === 'codex-access-token' ? 'selected' : ''} onClick={() => setCredentialType('codex-access-token')}>Codex account token</button></div>}
      {provider === 'openai-compatible' && <><label className="setup-label" htmlFor="provider-url">Responses API URL</label><input id="provider-url" className="setup-key" type="url" autoComplete="url" value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} placeholder="https://your-provider.example/v1/responses" disabled={saving} /><label className="setup-label" htmlFor="provider-model">Model name</label><input id="provider-model" className="setup-key" type="text" autoComplete="off" value={customModel} onChange={(event) => setCustomModel(event.target.value)} placeholder="the-model-name-your-provider-expects" disabled={saving} /><p className="setup-key-help">Use the provider’s HTTPS Responses API endpoint and exact model name. Both are stored as encrypted project secrets.</p></>}
      <label className="setup-label" htmlFor="provider-key">{credentialType === 'codex-access-token' ? 'Codex access token' : 'Provider API key'}</label>
      <input id="provider-key" className="setup-key" type="password" autoComplete="off" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={credentialType === 'codex-access-token' ? 'Paste your Codex access token' : provider === 'openai-codex' ? 'Paste your OpenAI project key' : 'Paste your Anthropic key'} disabled={saving || !selected?.available} />
      <p className="setup-key-help">{credentialType === 'codex-access-token' ? <a href="https://chatgpt.com/admin/access-tokens" target="_blank" rel="noreferrer">Create a Codex token ↗</a> : provider === 'openai-codex' ? <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer">Get an OpenAI key ↗</a> : provider === 'anthropic-claude' ? <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer">Get an Anthropic key ↗</a> : <span>Bring any compatible provider token</span>} <span>·</span> It stays encrypted in your project.</p>
      {provider === 'anthropic-claude' && <p className="setup-hint">Have Claude Pro/Max? Use the Nautilus companion for a local login, or use <a href="https://claude.ai/code" target="_blank" rel="noreferrer">Claude Code on the web ↗</a> for Anthropic-managed cloud sessions. Nautilus cloud jobs use an Anthropic API key.</p>}
      {selected?.accountNote && <p className="setup-hint">{selected.accountNote}</p>}
      {selected?.note && <p className="setup-hint">{selected.note}</p>}
      <div className="setup-reassurance"><span><Check size={14} /> No provider markup</span><span><Check size={14} /> Review before push</span><span><Check size={14} /> Revoke anytime</span></div>
      {message && <div className="setup-success"><CheckCircle2 size={16} />{message}</div>}
      <button className="primary-button setup-submit" onClick={save} disabled={!apiKey.trim() || (provider === 'openai-compatible' && (!baseUrl.trim() || !customModel.trim())) || saving || !selected?.available}>{saving ? 'Saving securely…' : selected?.configured ? 'Replace provider connection' : 'Connect agent'} <ArrowRight size={17} /></button>
      {selected?.configured && <button className="primary-button setup-submit" onClick={() => onReady(provider)} disabled={installing}>Start prompting <ArrowRight size={17} /></button>}
      {selected?.configured && <button className="ghost-button setup-submit" onClick={() => void install()} disabled={installing}>{installing ? 'Installing workflows…' : 'Install Nautilus workflows'}</button>}
      <div className="setup-provider-note"><LockKeyhole size={17} /><span><strong>Stored in encrypted repository secrets</strong><small>Nautilus never puts your key in the browser, prompt, patch, or logs.</small></span></div>
      <button className="text-button" onClick={() => void onSignOut()}>Sign out</button>
    </section>
  </div>
}

function JourneyStrip({ connected, activeStatus }: { connected: boolean; activeStatus?: LiveStatus }) {
  const steps = [
    { label: 'Connect code', done: connected },
    { label: 'Ask', done: Boolean(activeStatus), active: connected && !activeStatus },
    { label: 'Review', done: activeStatus === 'accepted', active: activeStatus === 'ready' },
    { label: 'Accept update', done: activeStatus === 'accepted', active: activeStatus === 'accepted' },
  ]
  return (
    <ol className="journey-strip" aria-label="How Nautilus works">
      {steps.map((step, index) => <li key={step.label} className={`${step.done ? 'done' : ''} ${step.active ? 'active' : ''}`}><span>{step.done ? <Check size={14} /> : index + 1}</span><strong>{step.label}</strong>{index < steps.length - 1 && <i />}</li>)}
    </ol>
  )
}

function WorkspaceHome({ mode, project, cloudWorkspace, cloudProvider, tasks, loading, error, companionAvailable, onStart, onOpenTask, onViewTasks, onLeaveDemo }: { mode: ProductMode; project: string; cloudWorkspace?: { owner: string; repo: string }; cloudProvider: string; tasks: LiveTask[]; loading: boolean; error: string | null; companionAvailable: boolean; onStart: (instructions: string, success?: string, avoid?: string, execution?: 'cloud' | 'companion') => Promise<void>; onOpenTask: (id: string) => void; onViewTasks: () => void; onLeaveDemo: () => void }) {
  const ready = tasks.filter((task) => task.status === 'ready')
  const active = tasks.find((task) => task.status === 'working' || task.status === 'queued')
  const latestStatus = ready[0]?.status ?? active?.status ?? tasks[0]?.status
  return (
    <div className="page workspace-page">
      {mode === 'demo' && <DemoBanner onLeave={onLeaveDemo} />}
      <section className="workspace-hero">
        <img src="/nautilus-hero-v2.png" alt="" />
        <div>
          <span className="eyebrow">{mode === 'live' ? 'Code connected' : 'Sample project'}</span>
          <h1>What should Nautilus change?</h1>
          <p>Ask in plain language. Nautilus works separately and brings the result back for your review.</p>
          <span className="project-pill"><FolderGit2 size={15} /> {project}</span>
        </div>
      </section>
      <JourneyStrip connected activeStatus={latestStatus} />
      <div className="workspace-status-row"><span><span className="status-dot" />Project connected</span><small>{companionAvailable ? 'Cloud runner is the default and works while your computer is off. Local mode is available when you need the private folder.' : 'Cloud tasks run from the latest synced project, even while your computer is off.'}</small></div>
      {error && <InlineNotice tone="warning" icon={<RefreshCw size={17} />}>{error}</InlineNotice>}
      <AskCard mode={mode} companionAvailable={companionAvailable} cloudWorkspace={cloudWorkspace} cloudProvider={cloudProvider} onStart={onStart} />
      <section className="home-grid">
        <div className="home-panel attention-panel">
          <div className="section-heading"><div><span className="eyebrow">Your attention</span><h2>{ready.length ? `${ready.length} update${ready.length === 1 ? '' : 's'} ready` : active ? 'Nautilus is working' : 'You are all caught up'}</h2></div>{(ready.length > 0 || active) && <button onClick={onViewTasks}>View all <ArrowRight size={15} /></button>}</div>
          {ready.length ? ready.slice(0, 2).map((task) => <TaskRow key={task.id} task={task} onClick={() => onOpenTask(task.id)} />) : active ? <TaskRow task={active} onClick={() => onOpenTask(active.id)} /> : <EmptyState icon={<CheckCircle2 size={24} />} title="Nothing needs you right now" copy="Start a task whenever you have something to change." />}
        </div>
        <div className="home-panel recent-panel">
          <div className="section-heading"><div><span className="eyebrow">Recent</span><h2>Latest tasks</h2></div><button onClick={onViewTasks}>All tasks</button></div>
          {loading && !tasks.length ? <LoadingState /> : tasks.slice(0, 3).map((task) => <TaskRow key={task.id} task={task} compact onClick={() => onOpenTask(task.id)} />)}
        </div>
      </section>
    </div>
  )
}

function DemoBanner({ onLeave }: { onLeave: () => void }) {
  return <div className="demo-banner"><Sparkles size={17} /><span><strong>Demo mode</strong> — everything here is sample data. Nothing is connected or sent anywhere.</span><button onClick={onLeave}>Pair instead</button></div>
}

function AskCard({ mode, companionAvailable, cloudWorkspace, cloudProvider, onStart }: { mode: ProductMode; companionAvailable: boolean; cloudWorkspace?: { owner: string; repo: string }; cloudProvider: string; onStart: (instructions: string, success?: string, avoid?: string, execution?: 'cloud' | 'companion') => Promise<void> }) {
  const [instructions, setInstructions] = useState('')
  const [success, setSuccess] = useState('')
  const [avoid, setAvoid] = useState('')
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [execution, setExecution] = useState<'cloud' | 'companion'>('cloud')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showExamples, setShowExamples] = useState(false)
  const submit = async () => {
    if (!instructions.trim() || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      await onStart(instructions.trim(), success.trim() || undefined, avoid.trim() || undefined, execution)
      setInstructions('')
      setSuccess('')
      setAvoid('')
    } catch {
      setError('Nautilus could not start this task. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }
  const openClaudeWeb = () => {
    if (!instructions.trim() || !cloudWorkspace) return
    const params = new URLSearchParams({ prompt: instructions.trim(), repositories: `${cloudWorkspace.owner}/${cloudWorkspace.repo}` })
    window.open(`https://claude.ai/code?${params.toString()}`, '_blank', 'noopener,noreferrer')
  }
  return (
    <section className="ask-card">
      <div className="ask-head"><div><span className="eyebrow">Ask Nautilus</span><h2>Describe what you want changed.</h2></div><span className="safe-copy"><ShieldCheck size={15} /> Review before ship</span></div>
      <label className="main-prompt"><span className="sr-only">What should Nautilus change?</span><textarea value={instructions} onChange={(event) => setInstructions(event.target.value)} onKeyDown={(event) => { if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') void submit() }} placeholder="For example: Fix the checkout button covering content on small screens…" /></label>
      <div className="prompt-toolbar"><span className="prompt-tip"><Sparkles size={13} /> Plain English is enough</span><button className="details-toggle" onClick={() => setShowExamples((open) => !open)} aria-expanded={showExamples}>Examples <ChevronDown size={15} /></button></div>
      {showExamples && <div className="prompt-suggestions">
        {['Fix a bug from a screenshot', 'Add a small feature', 'Explain and fix an error'].map((label) => <button key={label} onClick={() => setInstructions(label === 'Add a small feature' ? 'Add a small feature that ' : `${label}: `)}>{label}</button>)}
      </div>}
      <button className="details-toggle" onClick={() => setDetailsOpen((open) => !open)} aria-expanded={detailsOpen}>Add helpful details <ChevronDown size={15} /></button>
      {detailsOpen && <div className="helpful-details">
        <label><span>How will you know it is right? <small>Optional</small></span><textarea value={success} onChange={(event) => setSuccess(event.target.value)} placeholder="The button stays visible and the page works at every screen size." /></label>
        <label><span>Anything to avoid? <small>Optional</small></span><textarea value={avoid} onChange={(event) => setAvoid(event.target.value)} placeholder="Do not change the desktop layout." /></label>
      </div>}
      {error && <p className="form-error"><AlertCircle size={15} /> {error}</p>}
      {mode === 'live' && <div className="execution-choice" role="group" aria-label="Where should Nautilus run?"><button type="button" className={execution === 'cloud' ? 'selected' : ''} onClick={() => setExecution('cloud')}><Cloud size={15} /><span><strong>Cloud runner <em>Recommended</em></strong><small>Runs while your computer is off</small></span></button><button type="button" className={execution === 'companion' ? 'selected' : ''} onClick={() => setExecution('companion')} disabled={!companionAvailable}><MonitorUp size={15} /><span><strong>Your computer</strong><small>Private local folder; keep it awake</small></span></button></div>}
      <div className="ask-footer"><p>{mode === 'demo' ? 'This starts a sample task in your browser.' : execution === 'companion' ? 'Private local mode: your prompt waits until your computer wakes.' : 'Cloud mode: Nautilus works from your latest synced project, even while your computer is off.'}</p><div className="ask-actions"><button className="primary-button start-task" disabled={!instructions.trim() || submitting} onClick={() => void submit()}>{submitting ? <LoaderCircle className="spin" size={17} /> : <Send size={17} />} Start task</button>{cloudProvider === 'anthropic-claude' && cloudWorkspace && <button className="ghost-button claude-web-button" disabled={!instructions.trim() || submitting} onClick={openClaudeWeb}><ExternalLink size={16} /> Use Claude subscription</button>}</div></div>
    </section>
  )
}

function TasksPage({ mode, tasks, loading, error, onOpenTask, onPair }: { mode: ProductMode; tasks: LiveTask[]; loading: boolean; error: string | null; onOpenTask: (id: string) => void; onPair: () => void }) {
  const [filter, setFilter] = useState<'all' | 'working' | 'ready' | 'accepted'>('all')
  const [query, setQuery] = useState('')
  const visible = useMemo(() => tasks.filter((task) => {
    const statusMatch = filter === 'all' || (filter === 'working' ? task.status === 'queued' || task.status === 'working' : task.status === filter)
    return statusMatch && `${task.title} ${task.project}`.toLowerCase().includes(query.toLowerCase())
  }), [filter, query, tasks])
  if (mode === 'welcome') return <UnpairedPage title="Your tasks will appear here" copy="Connect a project to see cloud work from your phone, or add a private local folder." onPair={onPair} />
  return (
    <div className="page tasks-page">
      {mode === 'demo' && <DemoBanner onLeave={onPair} />}
      <div className="page-heading"><span className="eyebrow">Tasks</span><h1>Everything Nautilus is working on.</h1><p>See what is moving, what needs you, and what you have accepted.</p></div>
      <div className="task-toolbar">
        <label className="search-field"><Search size={17} /><span className="sr-only">Search tasks</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search tasks" /></label>
        <div className="filter-tabs" role="tablist" aria-label="Filter tasks">
          {(['all', 'working', 'ready', 'accepted'] as const).map((item) => <button role="tab" aria-selected={filter === item} className={filter === item ? 'active' : ''} key={item} onClick={() => setFilter(item)}>{item === 'all' ? 'All' : item === 'working' ? 'Working' : item === 'ready' ? 'Ready for you' : 'Accepted'}</button>)}
        </div>
      </div>
      {error && <InlineNotice tone="warning" icon={<RefreshCw size={17} />}>{error}</InlineNotice>}
      <section className="task-list">
        {loading && !tasks.length ? <LoadingState /> : visible.length ? visible.map((task) => <TaskRow key={task.id} task={task} onClick={() => onOpenTask(task.id)} />) : <EmptyState icon={<Search size={24} />} title="No tasks found" copy="Try another filter or search." />}
      </section>
    </div>
  )
}

function TaskRow({ task, onClick, compact = false }: { task: LiveTask; onClick: () => void; compact?: boolean }) {
  return (
    <button className={`task-row ${compact ? 'compact' : ''}`} onClick={onClick}>
      <span className={`task-icon status-${task.status}`}>{task.status === 'accepted' ? <Check size={18} /> : task.status === 'ready' ? <MessageSquare size={18} /> : task.status === 'failed' ? <AlertCircle size={18} /> : <Activity size={18} />}</span>
      <span className="task-row-copy"><strong>{task.title}</strong><small>{task.project} · {relativeTime(task.updatedAt || task.createdAt)}</small></span>
      <StatusPill status={task.status} />
      <ChevronRight size={18} />
    </button>
  )
}

function StatusPill({ status }: { status: LiveStatus }) {
  const labels: Record<LiveStatus, string> = { queued: 'Getting ready', working: 'Working', ready: 'Ready for you', accepted: 'Accepted', failed: 'Needs attention' }
  return <span className={`status-pill status-${status}`}>{status === 'queued' || status === 'working' ? <LoaderCircle className="spin" size={13} /> : status === 'accepted' ? <Check size={13} /> : status === 'failed' ? <AlertCircle size={13} /> : <span className="status-dot" />}{labels[status]}</span>
}

function TaskDetail({ task, mode, onBack, onAccept, onRollback, onStartAnother }: { task: LiveTask; mode: ProductMode; onBack: () => void; onAccept: () => void; onRollback: () => void; onStartAnother: () => void }) {
  const summary = summaryItems(task.summary)
  const files = task.files ?? []
  const checks = task.checks ?? []
  return (
    <div className="page task-detail-page">
      {mode === 'demo' && <div className="detail-demo-note"><Sparkles size={15} /> Sample task · nothing is connected</div>}
      <button className="back-button" onClick={onBack}><ArrowLeft size={17} /> Back to tasks</button>
      <header className="task-detail-head"><div><StatusPill status={task.status} /><h1>{task.title}</h1><p>{task.project} · Updated {relativeTime(task.updatedAt || task.createdAt)}</p></div></header>

      {(task.status === 'queued' || task.status === 'working') && <WorkingPanel task={task} />}
      {task.status === 'ready' && <ReviewPanel summary={summary} checks={checks} files={files} onAccept={onAccept} />}
      {task.status === 'accepted' && <AcceptedPanel task={task} onRollback={onRollback} onStartAnother={onStartAnother} />}
      {task.status === 'failed' && <FailedPanel onStartAnother={onStartAnother} />}

      <TechnicalDetails task={task} />
    </div>
  )
}

function WorkingPanel({ task }: { task: LiveTask }) {
  const local = task.execution === 'companion'
  return (
    <section className="working-panel">
      <div className="working-orbit"><span><Sparkles size={23} /></span><i /></div>
      <div><span className="eyebrow">{local ? 'Running on your computer' : 'Working in the background'}</span><h2>Nautilus is making the change.</h2><p>{local ? 'Keep your paired computer awake while its local agent works. You can safely leave this page.' : 'You can close this page. The task will keep running online and appear here when it is ready.'}</p></div>
      <ol className="simple-progress">
        <li className="done"><span><Check size={13} /></span>Getting ready</li>
        <li className={task.status === 'working' ? 'active' : ''}><span>2</span>Understanding your project</li>
        <li><span>3</span>Making the change</li>
        <li><span>4</span>Checking the work</li>
      </ol>
    </section>
  )
}

function ReviewPanel({ summary, checks, files, onAccept }: { summary: string[]; checks: LiveCheck[]; files: LiveFile[]; onAccept: () => void }) {
  const passed = checks.filter((check) => isPassing(check.status)).length
  const allPassed = checks.length > 0 && passed === checks.length
  return (
    <>
      <section className="review-hero">
        <span className="review-icon"><CheckCircle2 size={24} /></span>
        <div><span className="eyebrow">Ready for you</span><h2>Your update is ready.</h2><p>{allPassed ? `Nautilus made the requested change and all ${checks.length} checks passed.` : 'Nautilus finished the change and prepared it for your review.'}</p></div>
      </section>
      <div className="review-layout">
        <section className="review-card"><span className="section-label">What changed</span>{summary.length ? <ul className="summary-list">{summary.map((item) => <li key={item}><Check size={15} /><span>{item}</span></li>)}</ul> : <p className="quiet-copy">Nautilus completed the requested update. Open technical details if you want to inspect the code.</p>}</section>
        <section className="review-card check-overview"><span className="section-label">Checks</span><div className={`check-result ${allPassed ? 'passed' : ''}`}><TestTube2 size={21} /><div><strong>{checks.length ? `${passed} of ${checks.length} passed` : 'Review complete'}</strong><span>{allPassed ? 'No problems were found.' : 'See technical details for more information.'}</span></div></div></section>
      </div>
      {files.length > 0 && <details className="code-preview"><summary><span><FileCode2 size={17} /> Preview code changes</span><small>{files.length} file{files.length === 1 ? '' : 's'}</small><ChevronDown size={17} /></summary><FileChanges files={files} /></details>}
      <div className="review-actions"><div><ShieldCheck size={17} /><span><strong>Your main project is still untouched.</strong><small>Accepting sends this update for final approval.</small></span></div><button className="primary-button accept-button" onClick={onAccept}><Check size={17} /> Accept update</button></div>
    </>
  )
}

function AcceptedPanel({ task, onRollback, onStartAnother }: { task: LiveTask; onRollback: () => void; onStartAnother: () => void }) {
  return (
    <section className="accepted-panel">
      <span className="accepted-mark"><Check size={28} /></span>
      <span className="eyebrow">Update accepted</span>
      <h2>Your approval was saved.</h2>
      <p>{task.url ? 'The update is ready for final approval in your connected project.' : 'Nautilus accepted this update. Its delivery details will appear when available.'}</p>
      <div className="accepted-actions">{task.url && <a className="primary-button" href={task.url} target="_blank" rel="noreferrer">View final approval <ArrowRight size={16} /></a>}{task.execution === 'companion' && <button className="ghost-button" onClick={onRollback}>Rollback last change</button>}<button className="ghost-button" onClick={onStartAnother}>Start another task</button></div>
    </section>
  )
}

function FailedPanel({ onStartAnother }: { onStartAnother: () => void }) {
  return <section className="failed-panel"><span><AlertCircle size={25} /></span><div><span className="eyebrow">Needs attention</span><h2>Nautilus could not finish this task.</h2><p>No update was accepted. Try again with a little more detail or start a new task.</p></div><button className="primary-button" onClick={onStartAnother}>Start a new task</button></section>
}

function TechnicalDetails({ task }: { task: LiveTask }) {
  const files = task.files ?? []
  const checks = task.checks ?? []
  const technical = task.technical
  return (
    <details className="technical-details">
      <summary><span><Layers3 size={17} /> Technical details</span><small>Branches, checks, files, and workflow</small><ChevronDown size={17} /></summary>
      <div className="technical-body">
        <div className="technical-facts">
          <TechFact label="Task ID" value={task.id} />
          <TechFact label="Status" value={task.status} />
          <TechFact label="Run location" value={task.execution === 'companion' ? 'Your computer' : 'Cloud runner'} />
          {technical?.branch && <TechFact label="Branch" value={technical.branch} copy />}
          {technical?.pullNumber && <TechFact label="Pull request" value={`#${technical.pullNumber}`} />}
          {technical?.workflowUrl && technical.workflowUrl !== '#' && <a href={technical.workflowUrl} target="_blank" rel="noreferrer">Open workflow <ArrowRight size={14} /></a>}
        </div>
        {checks.length > 0 && <div className="technical-section"><strong>Checks</strong>{checks.map((check) => <div className="technical-check" key={`${check.name}-${check.status}`}><span className={isPassing(check.status) ? 'pass-dot' : 'warn-dot'} />{check.name}<code>{check.status}</code></div>)}</div>}
        {files.length > 0 && <div className="technical-section"><strong>Changed files</strong>{files.map((file) => <div className="technical-file" key={file.path}><span>{file.path}</span><code className="plus">+{file.additions}</code><code className="minus">−{file.deletions}</code></div>)}</div>}
      </div>
    </details>
  )
}

function TechFact({ label, value, copy = false }: { label: string; value: string; copy?: boolean }) {
  return <div><small>{label}</small><code>{value}</code>{copy && <button onClick={() => void navigator.clipboard?.writeText(value)} aria-label={`Copy ${label}`}><Copy size={13} /></button>}</div>
}

function FileChanges({ files }: { files: LiveFile[] }) {
  const [selectedPath, setSelectedPath] = useState(files[0]?.path ?? '')
  const selected = files.find((file) => file.path === selectedPath) ?? files[0]
  if (!selected) return null
  return (
    <div className="file-changes">
      <div className="file-tabs" role="tablist" aria-label="Changed files">{files.map((file) => <button role="tab" aria-selected={selected.path === file.path} className={selected.path === file.path ? 'active' : ''} key={file.path} onClick={() => setSelectedPath(file.path)}><span>{shortPath(file.path)}</span><small><b>+{file.additions}</b> <i>−{file.deletions}</i></small></button>)}</div>
      <div className="patch-view"><div className="patch-head"><span>{selected.path}</span><button onClick={() => void navigator.clipboard?.writeText(selected.path)} aria-label="Copy file path"><Copy size={14} /></button></div>{selected.patch ? <pre><code>{selected.patch}</code></pre> : <div className="no-patch">A line-by-line preview is not available for this file.</div>}</div>
    </div>
  )
}

function SettingsPage({ mode, session, project, companionAvailable, onPair, onDisconnect, onInstall, notifications, onEnableNotifications, onLeaveDemo }: { mode: ProductMode; session: SessionState; project?: string; companionAvailable: boolean; onPair: () => void; onDisconnect: () => void; onInstall: () => void; notifications: boolean; onEnableNotifications: () => Promise<void>; onLeaveDemo: () => void }) {
  return (
    <div className="page settings-page">
      <div className="page-heading"><span className="eyebrow">Settings</span><h1>Your project and safety.</h1><p>See what is connected and what Nautilus will always ask you to approve.</p></div>
      <section className="settings-card">
        <div className="settings-heading"><span className="settings-icon"><FolderGit2 size={20} /></span><div><h2>Connected project</h2><p>The code Nautilus can work on from this device.</p></div></div>
        <div className="connection-row"><span className={`connection-symbol mode-${mode}`}><span className="status-dot" /></span><div><strong>{mode === 'live' ? project : mode === 'demo' ? 'Sample Storefront' : 'No project connected'}</strong><small>{mode === 'live' ? companionAvailable ? 'Cloud runner ready; private local folder also connected' : 'Cloud runner ready; computer can stay off' : mode === 'demo' ? 'Demo data only' : session.message ?? 'Connect a project to begin'}</small></div>{mode === 'live' ? <button onClick={onDisconnect}>Disconnect project</button> : mode === 'demo' ? <button onClick={onLeaveDemo}>Leave demo</button> : <button className="small-primary" onClick={onPair}>Connect project</button>}</div>
      </section>
      <section className="settings-card">
        <div className="settings-heading"><span className="settings-icon"><ShieldCheck size={20} /></span><div><h2>Safety</h2><p>These protections stay on for every task.</p></div></div>
        <SafetyRow title="Review every update" copy="Nautilus waits for you before accepting its work." />
        <SafetyRow title="Keep your main project untouched" copy="Updates stay separate until final approval." />
        <SafetyRow title="Limit access to the connected project" copy="This device cannot ask Nautilus to work elsewhere." />
      </section>
      <section className="settings-card install-card"><span><Zap size={21} /></span><div><h2>Install Nautilus</h2><p>Add it to your phone for quick access while you travel.</p></div><button className="ghost-button" onClick={onInstall}>Add to home screen</button></section>
      <section className="settings-card install-card"><span><MonitorUp size={21} /></span><div><h2>Optional: connect a private local folder</h2><p>Use this when a project should stay on your computer. Prompts wait while it is off and run when it wakes.</p><small className="install-note">Download the matching installer, run it, then paste your pairing code and choose the folder.</small></div><div className="settings-link-row"><a className="ghost-button" href="/install.sh" download="nautilus-install.sh">macOS / Linux</a><a className="ghost-button" href="/install.ps1" download="nautilus-install.ps1">Windows</a></div></section>
      <section className="settings-card install-card"><span><Activity size={21} /></span><div><h2>Task notifications</h2><p>{notifications ? 'You’ll be notified when a task is ready or needs attention.' : 'Get a notification when your agent finishes.'}</p></div><button className="ghost-button" onClick={() => void onEnableNotifications()} disabled={notifications}>{notifications ? 'Enabled' : 'Enable notifications'}</button></section>
      <details className="advanced-settings"><summary><span><Settings size={17} /> Advanced</span><ChevronDown size={16} /></summary><div><p>Live mode uses a paired access token stored only on this device. The token is sent to the Nautilus API with each request.</p><p>A powered-off computer cannot provide unsaved files, local-only data, or changes that have not been synced to the connected project.</p><code>Storage key: {TOKEN_KEY}</code></div></details>
    </div>
  )
}

function SafetyRow({ title, copy }: { title: string; copy: string }) {
  return <div className="safety-row"><span><LockKeyhole size={16} /></span><div><strong>{title}</strong><small>{copy}</small></div><i><Check size={13} /> On</i></div>
}

function UnpairedPage({ title, copy, onPair }: { title: string; copy: string; onPair: () => void }) {
  return <div className="page unpaired-page"><div className="unpaired-card"><NautilusMark size={52} /><h1>{title}</h1><p>{copy}</p><button className="primary-button" onClick={onPair}>Connect a project <ArrowRight size={16} /></button></div></div>
}

function PairModal({ session, onClose, onPair, onCreateLocal, onDemo }: { session: SessionState; onClose: () => void; onPair: (token: string) => Promise<boolean>; onCreateLocal: () => Promise<string | null>; onDemo: () => void }) {
  const [token, setToken] = useState('')
  const [pairing, setPairing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [localToken, setLocalToken] = useState<string | null>(null)
  const ref = useDialogFocus(true, onClose)
  const submit = async () => {
    if (!token.trim() || pairing) return
    setPairing(true)
    setError(null)
    const connected = await onPair(token)
    setPairing(false)
    if (connected) onClose()
    else setError('That code could not connect a project. Check it and try again.')
  }
  const createLocal = async () => {
    if (pairing) return
    setPairing(true); setError(null)
    const created = await onCreateLocal()
    setPairing(false)
    if (created) setLocalToken(created)
    else setError('Nautilus could not create a local connection. Please try again.')
  }
  return createPortal(
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div ref={ref} className="modal-card pair-modal" role="dialog" aria-modal="true" aria-labelledby="pair-title">
        <button className="modal-close" onClick={onClose} aria-label="Close"><X size={19} /></button>
        <span className="modal-icon"><Cloud size={22} /></span>
        <span className="eyebrow">Connect a computer</span>
        <h2 id="pair-title">Use a local folder.</h2>
        <p>Create a private connection for this device. Your project files and Claude/Codex login stay on the computer; Nautilus only carries prompts and task status.</p>
        {!localToken && <button className="primary-button local-pair-button" onClick={() => void createLocal()} disabled={pairing}>{pairing ? <LoaderCircle className="spin" size={17} /> : <MonitorUp size={17} />} Create local connection</button>}
        {localToken && <div className="local-token-card"><span className="eyebrow">Your private pairing token</span><code>{localToken}</code><button className="ghost-button" onClick={() => void navigator.clipboard?.writeText(localToken)}>Copy token</button><small>Run the computer installer, paste this token, choose the folder, and leave the companion running.</small></div>}
        {!localToken && <p className="pair-cloud-note">Already using GitHub cloud mode? You can connect it from the workspace setup instead.</p>}
        <ol className="pair-steps">
          <li><b>1</b><span><strong>Create a local connection here</strong><small>Nautilus makes a private token for your phone and computer.</small></span></li>
          <li><b>2</b><span><strong>Run the computer installer</strong><small>Choose the local folder and use the agent already signed in there.</small></span></li>
          <li><b>3</b><span><strong>Prompt from your phone</strong><small>Review every change before it reaches your project.</small></span></li>
        </ol>
        {!localToken && <label className="pair-field"><span>Already have a connection token?</span><input type="password" autoComplete="off" value={token} onChange={(event) => setToken(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void submit() }} placeholder="Paste token" /></label>}
        {(error || session.message) && <div className="modal-error"><AlertCircle size={16} /><span>{error ?? session.message}</span></div>}
        <div className="pair-trust"><ShieldCheck size={17} /><span>Nautilus will not show “Connected” until the service confirms your project.</span></div>
        <div className="modal-actions"><button className="ghost-button" onClick={onDemo}>Explore demo</button>{localToken ? <button className="primary-button" onClick={onClose}>Done <Check size={17} /></button> : <button className="primary-button" disabled={!token.trim() || pairing} onClick={() => void submit()}>{pairing ? <LoaderCircle className="spin" size={17} /> : <ArrowRight size={17} />} Use pairing code</button>}</div>
      </div>
    </div>, document.body,
  )
}

function AcceptUpdateModal({ task, mode, onClose, onAccept }: { task: LiveTask; mode: ProductMode; onClose: () => void; onAccept: () => Promise<void> }) {
  const [accepting, setAccepting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ref = useDialogFocus(true, onClose)
  const submit = async () => {
    setAccepting(true)
    setError(null)
    try {
      await onAccept()
    } catch {
      setError('Nautilus could not accept this update. Nothing was changed; please try again.')
      setAccepting(false)
    }
  }
  return createPortal(
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !accepting) onClose() }}>
      <div ref={ref} className="modal-card accept-modal" role="dialog" aria-modal="true" aria-labelledby="accept-title">
        <button className="modal-close" onClick={onClose} disabled={accepting} aria-label="Close"><X size={19} /></button>
        <span className="modal-icon accept-icon"><Check size={22} /></span>
        <span className="eyebrow">Final check</span>
        <h2 id="accept-title">Add this update to {task.project}?</h2>
        <p>{mode === 'demo' ? 'This only changes the sample task in your browser. Nothing will be sent anywhere.' : 'Nautilus will send the update to your connected project for final approval. Your main project will not change automatically.'}</p>
        <div className="accept-summary"><strong>{task.title}</strong><span><ShieldCheck size={15} /> Your main project stays untouched</span></div>
        {error && <div className="modal-error"><AlertCircle size={16} />{error}</div>}
        <div className="modal-actions"><button className="ghost-button" onClick={onClose} disabled={accepting}>Not yet</button><button className="primary-button" onClick={() => void submit()} disabled={accepting}>{accepting ? <LoaderCircle className="spin" size={17} /> : <Check size={17} />} Accept update</button></div>
      </div>
    </div>, document.body,
  )
}

function InlineNotice({ tone, icon, children }: { tone: 'warning' | 'info'; icon: ReactNode; children: ReactNode }) {
  return <div className={`inline-notice notice-${tone}`}>{icon}<span>{children}</span></div>
}

function EmptyState({ icon, title, copy }: { icon: ReactNode; title: string; copy: string }) {
  return <div className="empty-state">{icon}<strong>{title}</strong><p>{copy}</p></div>
}

function LoadingState() {
  return <div className="loading-state"><LoaderCircle className="spin" size={21} /><span>Refreshing tasks…</span></div>
}

function upsertTask(tasks: LiveTask[], next: LiveTask) {
  return [next, ...tasks.filter((task) => task.id !== next.id)].sort((a, b) => Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt))
}

function summaryItems(summary?: string | string[]) {
  if (!summary) return []
  return Array.isArray(summary) ? summary : [summary]
}

function makeTaskTitle(instructions: string) {
  const firstLine = instructions.trim().split(/\n|[.!?](?:\s|$)/)[0]
  return firstLine.length > 68 ? `${firstLine.slice(0, 65).trim()}…` : firstLine
}

function relativeTime(value: string) {
  const time = Date.parse(value)
  if (Number.isNaN(time)) return value
  const seconds = Math.max(0, Math.round((Date.now() - time) / 1000))
  if (seconds < 45) return 'just now'
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`
  if (seconds < 86400) return `${Math.round(seconds / 3600)} hr ago`
  if (seconds < 604800) return `${Math.round(seconds / 86400)} day${seconds < 172800 ? '' : 's'} ago`
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(time))
}

function isPassing(status: string) {
  return /pass|success|clean|complete|ok/i.test(status)
}

function shortPath(path: string) {
  return path.split('/').pop() ?? path
}

export default App
