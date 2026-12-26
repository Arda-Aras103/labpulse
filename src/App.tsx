import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  Calculator,
  ClipboardList,
  DollarSign,
  Layers,
  LogIn,
  LogOut,
  Plus,
  ShieldCheck,
} from 'lucide-react'
import { AuditLogPanel } from './components/AuditLogPanel'
import { AuthModal } from './components/AuthModal'
import { BlueprintsGrid } from './components/BlueprintsGrid'
import { CostEstimatorPanel } from './components/CostEstimatorPanel'
import { LabTable } from './components/LabTable'
import { NewLabModal, type NewLabDraft } from './components/NewLabModal'
import { RunbookModal } from './components/RunbookModal'
import {
  deleteCloudLab,
  fetchCloudWorkspace,
  fetchSessionUser,
  getBackendConfig,
  insertCloudEvent,
  insertCloudLab,
  loadLocalSandbox,
  resetLocalSandbox,
  saveLocalSandbox,
  signOutWithAmplify,
  updateCloudLab,
} from './lib/amplifyBackend'
import { buildSummaryMetrics, clampExtendedTtl, isLabProtected } from './lib/estimator'
import type {
  AuthUser,
  LabResourceSelection,
  LabSession,
  TeardownEvent,
  WorkshopBlueprint,
} from './types/lab'

type TabId = 'radar' | 'estimator' | 'blueprints' | 'audit'

export default function App() {
  const backendCfg = getBackendConfig()
  const [activeTab, setActiveTab] = useState<TabId>('radar')
  const [nowMs, setNowMs] = useState(() => Date.now())

  const [authUser, setAuthUser] = useState<AuthUser | null>(null)
  const [checkingAuth, setCheckingAuth] = useState(backendCfg.configured)
  const [showAuthModal, setShowAuthModal] = useState(false)

  const [labs, setLabs] = useState<LabSession[]>([])
  const [events, setEvents] = useState<TeardownEvent[]>([])

  const [newLabDraft, setNewLabDraft] = useState<Partial<NewLabDraft> | null>(null)
  const [runbookLab, setRunbookLab] = useState<LabSession | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const toastTimerRef = useRef<number | null>(null)
  const eventsRef = useRef<TeardownEvent[]>([])

  const isCloudSynced = backendCfg.configured && Boolean(authUser)

  useEffect(() => {
    eventsRef.current = events
  }, [events])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
    }
  }, [])

  const notify = (msg: string) => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
    setToast(msg)
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null)
      toastTimerRef.current = null
    }, 3400)
  }

  // Live 30-second ticker for TTL countdown accuracy
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000)
    return () => window.clearInterval(id)
  }, [])

  // Initial load: check Amplify Gen 3 session if backend is present, else load local demo sandbox
  useEffect(() => {
    let cancelled = false
    async function init() {
      if (backendCfg.configured) {
        const user = await fetchSessionUser()
        if (cancelled) return
        setCheckingAuth(false)
        if (user) {
          setAuthUser(user)
          const cloud = await fetchCloudWorkspace()
          if (cancelled) return
          if (!cloud.error) {
            setLabs(cloud.labs)
            setEvents(cloud.events)
            return
          }
          notify(`Cloud sync warning: ${cloud.error}`)
        }
      }
      const local = loadLocalSandbox()
      if (!cancelled) {
        setLabs(local.labs)
        setEvents(local.events)
      }
    }
    void init()
    return () => {
      cancelled = true
    }
  }, [backendCfg.configured])

  const persistLocalIfNeeded = (nextLabs: LabSession[], nextEvents: TeardownEvent[]) => {
    if (!isCloudSynced) {
      saveLocalSandbox(nextLabs, nextEvents)
    }
  }

  const handleAuthenticated = async (user: AuthUser) => {
    setAuthUser(user)
    const cloud = await fetchCloudWorkspace()
    if (!cloud.error) {
      setLabs(cloud.labs)
      setEvents(cloud.events)
      notify(`Signed in as ${user.email}. Synced with Amplify Gen 3 PostgreSQL (RLS).`)
    } else {
      notify(`Signed in, but could not load cloud rows: ${cloud.error}`)
    }
  }

  const handleSignOut = async () => {
    await signOutWithAmplify()
    setAuthUser(null)
    const local = loadLocalSandbox()
    setLabs(local.labs)
    setEvents(local.events)
    notify('Signed out. Switched back to Local Demo Sandbox.')
  }

  const recordAudit = async (entry: Omit<TeardownEvent, 'id' | 'createdAt'>, nextLabs: LabSession[]) => {
    if (isCloudSynced) {
      const res = await insertCloudEvent(entry)
      if (res.event) {
        setEvents((prev) => [res.event!, ...prev])
      } else if (res.error) {
        notify(`Audit log warning: ${res.error}`)
      }
      return
    }
    const localEvent: TeardownEvent = {
      ...entry,
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    }
    const nextEvents = [localEvent, ...eventsRef.current]
    eventsRef.current = nextEvents
    setEvents(nextEvents)
    persistLocalIfNeeded(nextLabs, nextEvents)
  }

  const handleCreateLab = async (draft: NewLabDraft, estimatedMonthlyUsd: number) => {
    const started = new Date()
    const expires = new Date(started.getTime() + draft.ttlHours * 3_600_000)

    const payload: Omit<LabSession, 'id' | 'createdAt'> = {
      name: draft.name,
      environment: draft.environment,
      region: draft.region,
      ownerLabel: draft.ownerLabel,
      blueprintId: draft.blueprintId ?? null,
      ttlHours: draft.ttlHours,
      startedAt: started.toISOString(),
      expiresAt: expires.toISOString(),
      status: 'running',
      protected: draft.protected || draft.environment === 'prod',
      budgetUsd: draft.budgetUsd,
      estimatedMonthlyUsd,
      resources: draft.resources,
      notes: draft.notes,
      tornDownAt: null,
    }

    let created: LabSession
    if (isCloudSynced) {
      const res = await insertCloudLab(payload)
      if (res.error || !res.lab) {
        notify(`Could not save lab: ${res.error ?? 'Unknown error'}`)
        return
      }
      created = res.lab
    } else {
      created = {
        ...payload,
        id: `lab-${Date.now()}`,
        createdAt: started.toISOString(),
      }
    }

    const nextLabs = [created, ...labs]
    setLabs(nextLabs)
    setNewLabDraft(null)
    setActiveTab('radar')

    await recordAudit(
      {
        labSessionId: created.id,
        labName: created.name,
        action: 'created',
        preventedMonthlyUsd: 0,
        summary: `Tracked ${created.ttlHours}h session in ${created.region} (~$${created.estimatedMonthlyUsd.toFixed(2)}/mo).`,
      },
      nextLabs,
    )
    notify(`Started tracking "${created.name}" (${created.ttlHours}h TTL).`)
  }

  const handleExtendLab = async (lab: LabSession, extraHours: number) => {
    const baseMs = Math.max(Date.now(), Date.parse(lab.expiresAt) || Date.now())
    const nextExpiresAt = new Date(baseMs + extraHours * 3_600_000).toISOString()
    const nextTtlHours = clampExtendedTtl(lab.ttlHours, extraHours)

    if (isCloudSynced) {
      const res = await updateCloudLab(lab.id, {
        expires_at: nextExpiresAt,
        ttl_hours: nextTtlHours,
      })
      if (res.error) {
        notify(`Update failed: ${res.error}`)
        return
      }
    }

    const nextLabs = labs.map((item) =>
      item.id === lab.id ? { ...item, expiresAt: nextExpiresAt, ttlHours: nextTtlHours } : item,
    )
    setLabs(nextLabs)
    await recordAudit(
      {
        labSessionId: lab.id,
        labName: lab.name,
        action: 'extended',
        preventedMonthlyUsd: 0,
        summary: `Extended TTL by +${extraHours}h in ${lab.region}.`,
      },
      nextLabs,
    )
    notify(`Extended "${lab.name}" by +${extraHours} hours.`)
  }

  const handleMarkTornDown = async (lab: LabSession) => {
    if (isLabProtected(lab)) {
      await recordAudit(
        {
          labSessionId: lab.id,
          labName: lab.name,
          action: 'protected_block',
          preventedMonthlyUsd: 0,
          summary: `Blocked teardown attempt because env=${lab.environment} protection guardrail is active.`,
        },
        labs,
      )
      notify(`Blocked: "${lab.name}" is protected (env=${lab.environment}).`)
      return
    }

    const tornDownAt = new Date().toISOString()
    if (isCloudSynced) {
      const res = await updateCloudLab(lab.id, { status: 'torn_down', torn_down_at: tornDownAt })
      if (res.error) {
        notify(`Could not mark torn down: ${res.error}`)
        return
      }
    }

    const nextLabs = labs.map((item) =>
      item.id === lab.id ? { ...item, status: 'torn_down' as const, tornDownAt } : item,
    )
    setLabs(nextLabs)
    await recordAudit(
      {
        labSessionId: lab.id,
        labName: lab.name,
        action: 'torn_down',
        preventedMonthlyUsd: lab.estimatedMonthlyUsd,
        summary: `Verified resource teardown in ${lab.region}; prevented ~$${lab.estimatedMonthlyUsd.toFixed(2)}/mo burn.`,
      },
      nextLabs,
    )
    notify(`Marked "${lab.name}" torn down. Saved ~$${lab.estimatedMonthlyUsd.toFixed(2)}/mo!`)
  }

  const handleDeleteLab = async (lab: LabSession) => {
    if (isLabProtected(lab)) {
      notify(`Protected session "${lab.name}" cannot be deleted.`)
      return
    }
    if (isCloudSynced) {
      const res = await deleteCloudLab(lab.id)
      if (res.error) {
        notify(`Delete failed: ${res.error}`)
        return
      }
    }
    const nextLabs = labs.filter((item) => item.id !== lab.id)
    setLabs(nextLabs)
    persistLocalIfNeeded(nextLabs, events)
    notify(`Removed "${lab.name}" from list.`)
  }

  const handleLaunchFromEstimator = (
    resources: LabResourceSelection[],
    monthlyUsd: number,
    assumeFreeTier: boolean,
  ) => {
    setNewLabDraft({
      name: '',
      environment: 'sandbox',
      region: 'eu-west-1',
      ttlHours: monthlyUsd >= 30 ? 4 : 6,
      budgetUsd: Math.max(2, Math.ceil(monthlyUsd / 10)),
      assumeFreeTier,
      resources,
    })
  }

  const handleUseBlueprint = (bp: WorkshopBlueprint) => {
    setNewLabDraft({
      name: bp.name,
      environment: bp.environment,
      region: bp.defaultRegion,
      blueprintId: bp.id,
      ttlHours: bp.recommendedTtlHours,
      resources: bp.resources,
      notes: bp.checklist[0] ?? '',
    })
  }

  const handleResetDemo = () => {
    const fresh = resetLocalSandbox()
    setLabs(fresh.labs)
    setEvents(fresh.events)
    notify('Demo workspace reset to initial sample labs.')
  }

  const metrics = useMemo(() => buildSummaryMetrics(labs, events, nowMs), [labs, events, nowMs])

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <div className="brand-icon">
              <Activity size={19} />
            </div>
            <div>
              <div className="brand-title">
                <span>LabPulse</span>
                <span className="badge running">AWS Amplify Gen 3</span>
              </div>
              <div className="brand-sub">Cloud Lab TTL Radar & Free-Tier Guardrails</div>
            </div>
          </div>

          <div className="topbar-actions">
            <span className={`mode-pill ${isCloudSynced ? 'cloud' : ''}`}>
              <span className="mode-dot" />
              {checkingAuth
                ? 'Checking session...'
                : isCloudSynced
                  ? `Postgres RLS · ${authUser?.email}`
                  : 'Local Demo Sandbox'}
            </span>

            {isCloudSynced ? (
              <button type="button" className="btn btn-sm" onClick={handleSignOut}>
                <LogOut size={14} />
                Sign Out
              </button>
            ) : (
              <button type="button" className="btn btn-sm" onClick={() => setShowAuthModal(true)}>
                <LogIn size={14} />
                {backendCfg.configured ? 'Sign In / Cloud Sync' : 'Cloud Sync Info'}
              </button>
            )}

            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setNewLabDraft({})}
            >
              <Plus size={15} />
              New Lab Session
            </button>
          </div>
        </div>
      </header>

      <main className="main-wrap">
        {!isCloudSynced && (
          <div className="banner">
            <div>
              <strong>Interactive Demo Mode:</strong> Explore live TTL leak alerts, simulate AWS Free-Tier
              traps (NAT Gateway, Elastic IP, EKS), and generate safe teardown runbooks immediately.
              {backendCfg.configured
                ? ' Sign in above to persist your labs to AWS Amplify Gen 3 PostgreSQL with Row Level Security.'
                : ' Deploy with aws amplifygen3 deploy to enable per-user PostgreSQL 17 RLS sync.'}
            </div>
            <button type="button" className="btn btn-sm" onClick={() => setActiveTab('estimator')}>
              Try Cost Trap Simulator
            </button>
          </div>
        )}

        <section className="kpi-grid" aria-label="Workspace FinOps Summary">
          <div className="kpi-card">
            <div className="kpi-label">
              <span>Active Labs</span>
              <Activity size={15} />
            </div>
            <div className="kpi-value">{metrics.activeLabs}</div>
            <div className="kpi-sub">{metrics.expiringSoonLabs} expiring within 2h</div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              <span>Overdue / Leak Risk</span>
              <AlertTriangle size={15} />
            </div>
            <div className={`kpi-value ${metrics.overdueLabs > 0 ? 'danger' : 'safe'}`}>
              {metrics.overdueLabs}
            </div>
            <div className="kpi-sub">
              {metrics.overdueLabs > 0 ? 'Immediate teardown recommended' : 'All active labs within TTL'}
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              <span>Active Monthly Burn</span>
              <DollarSign size={15} />
            </div>
            <div
              className={`kpi-value ${
                metrics.activeMonthlyBurnUsd >= 30
                  ? 'danger'
                  : metrics.activeMonthlyBurnUsd > 0
                    ? 'warn'
                    : 'safe'
              }`}
            >
              ${metrics.activeMonthlyBurnUsd.toFixed(2)}
            </div>
            <div className="kpi-sub">Projected if left running 30d</div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              <span>Prevented Waste</span>
              <ShieldCheck size={15} />
            </div>
            <div className="kpi-value safe">${metrics.preventedMonthlyWasteUsd.toFixed(2)}</div>
            <div className="kpi-sub">Saved from verified teardowns</div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              <span>Free-Tier Safety</span>
              <ShieldCheck size={15} />
            </div>
            <div
              className={`kpi-value ${
                metrics.safetyScore >= 80 ? 'safe' : metrics.safetyScore >= 50 ? 'warn' : 'danger'
              }`}
            >
              {metrics.safetyScore}/100
            </div>
            <div className="kpi-sub">Based on TTL compliance & burn</div>
          </div>
        </section>

        <div className="tabs-bar">
          <div className="tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'radar'}
              className={`tab-btn ${activeTab === 'radar' ? 'active' : ''}`}
              onClick={() => setActiveTab('radar')}
            >
              <Activity size={15} />
              Active Radar
              <span className="tab-count">{labs.length}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'estimator'}
              className={`tab-btn ${activeTab === 'estimator' ? 'active' : ''}`}
              onClick={() => setActiveTab('estimator')}
            >
              <Calculator size={15} />
              Pre-Flight Cost Estimator
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'blueprints'}
              className={`tab-btn ${activeTab === 'blueprints' ? 'active' : ''}`}
              onClick={() => setActiveTab('blueprints')}
            >
              <Layers size={15} />
              Workshop Blueprints
              <span className="tab-count">4</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'audit'}
              className={`tab-btn ${activeTab === 'audit' ? 'active' : ''}`}
              onClick={() => setActiveTab('audit')}
            >
              <ClipboardList size={15} />
              Audit & Savings
              <span className="tab-count">{events.length}</span>
            </button>
          </div>
        </div>

        {activeTab === 'radar' && (
          <LabTable
            labs={labs}
            nowMs={nowMs}
            onExtend={handleExtendLab}
            onMarkTornDown={handleMarkTornDown}
            onDelete={handleDeleteLab}
            onOpenRunbook={setRunbookLab}
          />
        )}

        {activeTab === 'estimator' && (
          <CostEstimatorPanel onLaunchTrackedLab={handleLaunchFromEstimator} />
        )}

        {activeTab === 'blueprints' && <BlueprintsGrid onUseBlueprint={handleUseBlueprint} />}

        {activeTab === 'audit' && (
          <AuditLogPanel
            labs={labs}
            events={events}
            isLocalSandbox={!isCloudSynced}
            onResetDemo={handleResetDemo}
          />
        )}
      </main>

      <footer className="footer">
        LabPulse · Built for the AWS Amplify Your Ideas Hackathon with AWS Amplify Gen 3, Managed PostgreSQL
        17 RLS, and React + TypeScript.
      </footer>

      {newLabDraft !== null && (
        <NewLabModal
          initialDraft={newLabDraft}
          onSubmit={handleCreateLab}
          onClose={() => setNewLabDraft(null)}
        />
      )}

      {runbookLab && <RunbookModal lab={runbookLab} onClose={() => setRunbookLab(null)} />}

      {showAuthModal && (
        <AuthModal onAuthenticated={handleAuthenticated} onClose={() => setShowAuthModal(false)} />
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  )
}
