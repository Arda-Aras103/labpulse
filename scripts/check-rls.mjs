/**
 * Two-user + signed-out Row Level Security verification script for LabPulse
 * Run ONLY against the local stack or a preview deployment (never production).
 *
 * Usage (local stack):
 *   AMPLIFY_BACKEND_URL=http://localhost:3001 \
 *   AMPLIFY_BACKEND_PUBLISHABLE_KEY=hpk_v1.local \
 *   CHECK_LOGIN_PASSWORD="$(openssl rand -base64 18)" \
 *   node scripts/check-rls.mjs
 *
 * After running (pass or fail), delete the printed test users:
 *   aws amplifygen3 local backend user delete --email <email> --yes
 *   (or --env preview for a preview deployment)
 */
import assert from 'node:assert/strict'
import { createClientFromEnv } from '@aws-amplifygen3/backend-client-js'

const password = process.env.CHECK_LOGIN_PASSWORD
if (!password || password.length < 12) {
  console.error('Set CHECK_LOGIN_PASSWORD (>=12 chars), e.g. CHECK_LOGIN_PASSWORD="$(openssl rand -base64 18)"')
  process.exit(1)
}

const createdEmails = []

async function signUpAndSignIn(tag) {
  const client = createClientFromEnv()
  const email = `labpulse-rls-${tag}-${Date.now()}@example.com`
  createdEmails.push(email)
  console.log('test user:', email)

  const up = await client.auth.signUp.email({ email, password, name: `RLS ${tag}` })
  if (up.error) throw new Error(`signUp(${tag}): ${up.error.code ?? ''} ${up.error.message}`)

  if (!up.data?.session) {
    const inn = await client.auth.signIn.email({ email, password })
    if (inn.error) throw new Error(`signIn(${tag}): ${inn.error.code ?? ''} ${inn.error.message}`)
  }
  return client
}

const anon = createClientFromEnv()
const userA = await signUpAndSignIn('a')
const userB = await signUpAndSignIn('b')

let devLabId = null
let prodLabId = null

try {
  // 1) Signed-out anon must have zero table grants (42501)
  const anonLabs = await anon.from('lab_sessions').select('id')
  assert.equal(anonLabs.error?.code, '42501', `Expected 42501 for anon lab_sessions, got ${JSON.stringify(anonLabs.error)}`)
  const anonEvents = await anon.from('teardown_events').select('id')
  assert.equal(anonEvents.error?.code, '42501', `Expected 42501 for anon teardown_events, got ${JSON.stringify(anonEvents.error)}`)

  // 2) User A creates a dev lab and an audit event
  const expiresAt = new Date(Date.now() + 4 * 3_600_000).toISOString()
  const insDev = await userA
    .from('lab_sessions')
    .insert({
      name: 'RLS Test Dev Lab',
      environment: 'dev',
      region: 'eu-west-1',
      ttl_hours: 4,
      expires_at: expiresAt,
      status: 'running',
      protected: false,
      estimated_monthly_usd: 32.85,
      resources: [{ resourceId: 'nat-gateway', quantity: 1 }],
    })
    .select('id, owner_id')
    .single()
  if (insDev.error) throw new Error(`insert dev lab: ${insDev.error.code} ${insDev.error.message}`)
  devLabId = insDev.data.id

  const insEvt = await userA
    .from('teardown_events')
    .insert({
      lab_session_id: devLabId,
      lab_name: 'RLS Test Dev Lab',
      action: 'created',
      prevented_monthly_usd: 0,
      summary: 'RLS check event',
    })
    .select('id')
    .single()
  if (insEvt.error) throw new Error(`insert own event: ${insEvt.error.code} ${insEvt.error.message}`)

  // 3) Owner isolation: A sees 1 row, B sees 0 rows, B cannot update/delete A's row
  const aRows = await userA.from('lab_sessions').select('id').eq('id', devLabId)
  const bRows = await userB.from('lab_sessions').select('id').eq('id', devLabId)
  assert.equal(aRows.data?.length, 1, 'User A should see own lab')
  assert.equal(bRows.data?.length, 0, 'User B must see 0 of User A labs')

  const bUpdate = await userB.from('lab_sessions').update({ notes: 'tampered' }).eq('id', devLabId).select('id')
  assert.equal(bUpdate.data?.length ?? 0, 0, 'User B must not update User A lab')

  // 4) Cross-tenant FK probe blocked on teardown_events
  const bCrossFk = await userB
    .from('teardown_events')
    .insert({
      lab_session_id: devLabId,
      lab_name: 'Cross-tenant probe',
      action: 'created',
      prevented_monthly_usd: 0,
      summary: 'Should fail RLS',
    })
    .select('id')
  assert.equal(
    bCrossFk.error?.code,
    'WRITE_CONFLICT',
    `Expected WRITE_CONFLICT on cross-tenant lab_session_id FK, got ${JSON.stringify(bCrossFk)}`,
  )

  // 5) Append-only audit log: User A cannot mutate or delete teardown_events (42501)
  const aDelEvt = await userA.from('teardown_events').delete().eq('id', insEvt.data.id)
  assert.equal(aDelEvt.error?.code, '42501', `Expected 42501 on teardown_events DELETE, got ${JSON.stringify(aDelEvt.error)}`)

  // 6) Database-level env=prod guardrail blocks teardown & delete
  const insProd = await userA
    .from('lab_sessions')
    .insert({
      name: 'RLS Test Prod Portal',
      environment: 'prod',
      region: 'eu-west-1',
      ttl_hours: 24,
      expires_at: expiresAt,
      status: 'running',
      protected: true,
      estimated_monthly_usd: 0,
      resources: [{ resourceId: 'amplify-gen3-basic', quantity: 1 }],
    })
    .select('id')
    .single()
  if (insProd.error) throw new Error(`insert prod lab: ${insProd.error.code} ${insProd.error.message}`)
  prodLabId = insProd.data.id

  const prodTear = await userA
    .from('lab_sessions')
    .update({ status: 'torn_down' })
    .eq('id', prodLabId)
    .select('id')
  assert.ok(prodTear.error, 'Marking env=prod torn_down must fail DB CHECK constraint')

  const prodDowngrade = await userA
    .from('lab_sessions')
    .update({ environment: 'dev', protected: false })
    .eq('id', prodLabId)
    .select('id')
  assert.ok(prodDowngrade.error, 'Downgrading env=prod or protected via UPDATE must fail DB trigger')

  const prodDel = await userA.from('lab_sessions').delete().eq('id', prodLabId).select('id')
  assert.equal(prodDel.data?.length ?? 0, 0, 'Deleting env=prod must be blocked by RLS')

  console.log('ALL RLS & GUARDRAIL CHECKS PASSED')
} finally {
  if (devLabId != null) {
    await userA.from('lab_sessions').delete().eq('id', devLabId)
  }
  console.log('\nClean up test users (also remove prodLabId if created on preview):')
  for (const email of createdEmails) {
    console.log(`  aws amplifygen3 local backend user delete --email ${email} --yes`)
  }
}
