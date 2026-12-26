import { createClient } from '@aws-amplifygen3/backend-client-js'
import { createSeedDemoData } from '../data/catalog'
import type { AuthUser, LabResourceSelection, LabSession, TeardownEvent } from '../types/lab'

const STORAGE_LABS_KEY = 'labpulse:demo:labs:v1'
const STORAGE_EVENTS_KEY = 'labpulse:demo:events:v1'

export interface BackendState {
  mode: 'amplify-gen3' | 'local-sandbox'
  endpointConfigured: boolean
}

export function getBackendConfig(): { url: string; publishableKey: string; configured: boolean } {
  const url = (import.meta.env.AMPLIFY_BACKEND_URL ?? '').trim()
  const publishableKey = (import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? '').trim()
  return {
    url,
    publishableKey,
    configured: Boolean(url && publishableKey),
  }
}

// Single browser client instance per Amplify Gen 3 backend-page-with-login recipe
let amplifyClient: ReturnType<typeof createClient<any>> | undefined

export function getAmplifyClient() {
  const cfg = getBackendConfig()
  if (!cfg.configured) return null
  if (!amplifyClient) {
    amplifyClient = createClient(cfg.url, cfg.publishableKey)
  }
  return amplifyClient
}

interface LabRow {
  id: number | string
  name: string
  environment: LabSession['environment']
  region: string
  owner_label: string
  blueprint_id: string | null
  ttl_hours: number
  started_at: string
  expires_at: string
  status: LabSession['status']
  protected: boolean
  budget_usd: number | string
  estimated_monthly_usd: number | string
  resources: LabResourceSelection[]
  notes: string
  torn_down_at: string | null
  created_at: string
}

interface EventRow {
  id: number | string
  lab_session_id: number | string | null
  lab_name: string
  action: TeardownEvent['action']
  prevented_monthly_usd: number | string
  summary: string
  created_at: string
}

function mapLabRow(row: LabRow): LabSession {
  return {
    id: String(row.id),
    name: row.name,
    environment: row.environment,
    region: row.region,
    ownerLabel: row.owner_label ?? '',
    blueprintId: row.blueprint_id,
    ttlHours: Number(row.ttl_hours),
    startedAt: row.started_at,
    expiresAt: row.expires_at,
    status: row.status,
    protected: Boolean(row.protected),
    budgetUsd: Number(row.budget_usd ?? 0),
    estimatedMonthlyUsd: Number(row.estimated_monthly_usd ?? 0),
    resources: Array.isArray(row.resources) ? row.resources : [],
    notes: row.notes ?? '',
    tornDownAt: row.torn_down_at,
    createdAt: row.created_at,
  }
}

function mapEventRow(row: EventRow): TeardownEvent {
  return {
    id: String(row.id),
    labSessionId: row.lab_session_id != null ? String(row.lab_session_id) : null,
    labName: row.lab_name,
    action: row.action,
    preventedMonthlyUsd: Number(row.prevented_monthly_usd ?? 0),
    summary: row.summary ?? '',
    createdAt: row.created_at,
  }
}

// Local sandbox helpers
export function loadLocalSandbox(): { labs: LabSession[]; events: TeardownEvent[] } {
  try {
    const rawLabs = localStorage.getItem(STORAGE_LABS_KEY)
    const rawEvents = localStorage.getItem(STORAGE_EVENTS_KEY)
    if (rawLabs && rawEvents) {
      return {
        labs: JSON.parse(rawLabs) as LabSession[],
        events: JSON.parse(rawEvents) as TeardownEvent[],
      }
    }
  } catch {
    // Fallback to clean seed data if storage is unavailable
  }
  const seed = createSeedDemoData()
  saveLocalSandbox(seed.labs, seed.events)
  return seed
}

export function saveLocalSandbox(labs: LabSession[], events: TeardownEvent[]): void {
  try {
    localStorage.setItem(STORAGE_LABS_KEY, JSON.stringify(labs))
    localStorage.setItem(STORAGE_EVENTS_KEY, JSON.stringify(events))
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

export function resetLocalSandbox(): { labs: LabSession[]; events: TeardownEvent[] } {
  const seed = createSeedDemoData()
  saveLocalSandbox(seed.labs, seed.events)
  return seed
}

// Amplify Gen 3 Auth & RLS-backed Data API operations
export async function fetchSessionUser(): Promise<AuthUser | null> {
  const client = getAmplifyClient()
  if (!client) return null
  const { data, error } = await client.auth.getSession()
  if (error || !data?.session?.user) return null
  const u = data.session.user
  return {
    id: String(u.id),
    email: String(u.email ?? ''),
    name: String(u.name ?? u.email ?? 'Builder'),
  }
}

export async function signUpWithAmplify(input: {
  email: string
  password: string
  name: string
}): Promise<{ user?: AuthUser; error?: string }> {
  const client = getAmplifyClient()
  if (!client) return { error: 'Amplify Gen 3 backend URL is not configured in this local preview.' }
  const res = await client.auth.signUp.email(input)
  if (res.error) {
    return { error: res.error.message || 'Could not create account. Check your password strength and email.' }
  }
  const signInRes = await client.auth.signIn.email({
    email: input.email,
    password: input.password,
  })
  if (signInRes.error) {
    return { error: signInRes.error.message || 'Account created. Please sign in.' }
  }
  const user = await fetchSessionUser()
  return { user: user ?? undefined }
}

export async function signInWithAmplify(input: {
  email: string
  password: string
}): Promise<{ user?: AuthUser; error?: string }> {
  const client = getAmplifyClient()
  if (!client) return { error: 'Amplify Gen 3 backend URL is not configured in this local preview.' }
  const res = await client.auth.signIn.email(input)
  if (res.error) {
    return { error: res.error.message || 'Invalid email or password.' }
  }
  const user = await fetchSessionUser()
  return { user: user ?? undefined }
}

export async function signOutWithAmplify(): Promise<void> {
  const client = getAmplifyClient()
  if (!client) return
  await client.auth.signOut()
}

export async function fetchCloudWorkspace(): Promise<{
  labs: LabSession[]
  events: TeardownEvent[]
  error?: string
}> {
  const client = getAmplifyClient()
  if (!client) return { labs: [], events: [], error: 'Backend not configured' }

  const [labsRes, eventsRes] = await Promise.all([
    client.from('lab_sessions').select('*').order('created_at', { ascending: false }),
    client.from('teardown_events').select('*').order('created_at', { ascending: false }).limit(50),
  ])

  if (labsRes.error) return { labs: [], events: [], error: labsRes.error.message }
  if (eventsRes.error) return { labs: [], events: [], error: eventsRes.error.message }

  return {
    labs: (labsRes.data as LabRow[]).map(mapLabRow),
    events: (eventsRes.data as EventRow[]).map(mapEventRow),
  }
}

export async function insertCloudLab(
  lab: Omit<LabSession, 'id' | 'createdAt'>,
): Promise<{ lab?: LabSession; error?: string }> {
  const client = getAmplifyClient()
  if (!client) return { error: 'Backend not configured' }

  const { data, error } = await client
    .from('lab_sessions')
    .insert({
      name: lab.name,
      environment: lab.environment,
      region: lab.region,
      owner_label: lab.ownerLabel,
      blueprint_id: lab.blueprintId ?? null,
      ttl_hours: lab.ttlHours,
      started_at: lab.startedAt,
      expires_at: lab.expiresAt,
      status: lab.status,
      protected: lab.protected,
      budget_usd: lab.budgetUsd,
      estimated_monthly_usd: lab.estimatedMonthlyUsd,
      resources: lab.resources,
      notes: lab.notes,
      torn_down_at: lab.tornDownAt ?? null,
    })
    .select()
    .single()

  if (error || !data) return { error: error?.message ?? 'Failed to save lab session' }
  return { lab: mapLabRow(data as LabRow) }
}

export async function updateCloudLab(
  id: string,
  patch: Partial<{
    expires_at: string
    ttl_hours: number
    status: LabSession['status']
    torn_down_at: string | null
    protected: boolean
  }>,
): Promise<{ lab?: LabSession; error?: string }> {
  const client = getAmplifyClient()
  if (!client) return { error: 'Backend not configured' }

  const { data, error } = await client
    .from('lab_sessions')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', Number(id))
    .select()
    .single()

  if (error || !data) return { error: error?.message ?? 'Failed to update lab session' }
  return { lab: mapLabRow(data as LabRow) }
}

export async function deleteCloudLab(id: string): Promise<{ error?: string }> {
  const client = getAmplifyClient()
  if (!client) return { error: 'Backend not configured' }
  const { error } = await client.from('lab_sessions').delete().eq('id', Number(id))
  return error ? { error: error.message } : {}
}

export async function insertCloudEvent(
  event: Omit<TeardownEvent, 'id' | 'createdAt'>,
): Promise<{ event?: TeardownEvent; error?: string }> {
  const client = getAmplifyClient()
  if (!client) return { error: 'Backend not configured' }

  const numericSessionId =
    event.labSessionId && /^\d+$/.test(event.labSessionId) ? Number(event.labSessionId) : null

  const { data, error } = await client
    .from('teardown_events')
    .insert({
      lab_session_id: numericSessionId,
      lab_name: event.labName,
      action: event.action,
      prevented_monthly_usd: event.preventedMonthlyUsd,
      summary: event.summary,
    })
    .select()
    .single()

  if (error || !data) return { error: error?.message ?? 'Failed to record audit event' }
  return { event: mapEventRow(data as EventRow) }
}
