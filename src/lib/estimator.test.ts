import { describe, expect, it } from 'vitest'
import { createSeedDemoData } from '../data/catalog'
import {
  MAX_TTL_HOURS,
  buildSummaryMetrics,
  calculateCostBreakdown,
  clampExtendedTtl,
  exportReportCsv,
  generateTeardownRunbook,
  getLabLifecycle,
  isLabProtected,
} from './estimator'

describe('LabPulse FinOps Estimator & Guardrails', () => {
  it('flags NAT Gateway and Elastic IP as non-Free-Tier bill traps even when Free Tier is enabled', () => {
    const breakdown = calculateCostBreakdown(
      [
        { resourceId: 'nat-gateway', quantity: 2 },
        { resourceId: 'elastic-ip-idle', quantity: 2 },
        { resourceId: 'ec2-t4g-micro', quantity: 1 },
      ],
      true,
    )

    expect(breakdown.monthlyGrossUsd).toBe(79.13)
    // Single t4g.micro ($6.13) covered by Free Tier; 2x NAT ($65.70) + 2x EIP ($7.30) = $73.00
    expect(breakdown.monthlyWithFreeTierUsd).toBe(73)
    expect(breakdown.riskLevel).toBe('high')
    expect(breakdown.warnings.some((w) => w.resourceId === 'nat-gateway' && w.severity === 'critical')).toBe(
      true,
    )
    expect(breakdown.warnings.some((w) => w.resourceId === 'elastic-ip-idle')).toBe(true)
  })

  it('keeps Amplify Gen 3 Basic + Lambda Always Free at $0.00/mo with safe risk level', () => {
    const breakdown = calculateCostBreakdown(
      [
        { resourceId: 'amplify-gen3-basic', quantity: 1 },
        { resourceId: 'lambda-always-free', quantity: 3 },
      ],
      true,
    )

    expect(breakdown.monthlyWithFreeTierUsd).toBe(0)
    expect(breakdown.warnings).toHaveLength(0)
    expect(breakdown.riskLevel).toBe('safe')
  })

  it('blocks destructive teardown commands when protected or env=prod (case-insensitive)', () => {
    const { labs } = createSeedDemoData(Date.parse('2026-12-26T12:00:00Z'))
    const prodLab = labs.find((l) => l.environment === 'prod')!
    expect(isLabProtected(prodLab)).toBe(true)

    const runbook = generateTeardownRunbook(prodLab)
    expect(runbook.blockedByGuardrail).toBe(true)
    expect(runbook.awsCliCleanup).toContain('Blocked by LabPulse prod guardrail')
    expect(runbook.awsCliCleanup).not.toContain('terminate-instances')
  })

  it('generates region-scoped dry-run, cleanup, and post-teardown leak check commands for dev/sandbox labs', () => {
    const { labs } = createSeedDemoData(Date.parse('2026-12-26T12:00:00Z'))
    const natLab = labs.find((l) => l.id === 'demo-lab-1')!
    const runbook = generateTeardownRunbook(natLab)

    expect(runbook.blockedByGuardrail).toBe(false)
    expect(runbook.awsCliDryRun).toContain('--region eu-west-1')
    expect(runbook.awsCliDryRun).toContain('describe-nat-gateways')
    expect(runbook.awsCliCleanup).toContain('delete-nat-gateway')
    expect(runbook.awsCliCleanup).toContain('release-address')
    expect(runbook.verificationCommand).toContain('AssociationId==null && NetworkInterfaceId==null')
  })

  it('classifies TTL lifecycle accurately across running, expiring_soon, expired, and torn_down', () => {
    const now = Date.parse('2026-12-26T12:00:00Z')
    const { labs } = createSeedDemoData(now)

    expect(getLabLifecycle(labs[0], now).state).toBe('expiring_soon')
    expect(getLabLifecycle(labs[1], now).state).toBe('expired')
    expect(getLabLifecycle(labs[2], now).state).toBe('running')
    expect(getLabLifecycle(labs[3], now).state).toBe('torn_down')
  })

  it('computes accurate summary KPIs and safely escapes CSV output', () => {
    const now = Date.parse('2026-12-26T12:00:00Z')
    const { labs, events } = createSeedDemoData(now)
    const metrics = buildSummaryMetrics(labs, events, now)

    expect(metrics.activeLabs).toBe(3)
    expect(metrics.overdueLabs).toBe(1)
    expect(metrics.expiringSoonLabs).toBe(1)
    expect(metrics.preventedMonthlyWasteUsd).toBe(133.74)

    const csv = exportReportCsv([
      {
        ...labs[0],
        name: 'Lab "Alpha", Multi-AZ',
      },
    ])
    expect(csv).toContain('"Lab ""Alpha"", Multi-AZ"')
  })

  it('offsets only the first Free-Tier unit when multiple Free-Tier instances are selected', () => {
    const breakdown = calculateCostBreakdown(
      [{ resourceId: 'ec2-t4g-micro', quantity: 2 }],
      true,
    )
    expect(breakdown.monthlyGrossUsd).toBe(12.26)
    expect(breakdown.monthlyWithFreeTierUsd).toBe(6.13)
    expect(breakdown.freeTierCoveredMonthlyUsd).toBe(6.13)
  })

  it('neutralizes CSV spreadsheet formula injection payloads', () => {
    const { labs } = createSeedDemoData(Date.parse('2026-12-26T12:00:00Z'))
    const csv = exportReportCsv([
      {
        ...labs[0],
        name: '=HYPERLINK("https://evil.example","Click")',
        ownerLabel: '+SUM(1,2)',
      },
    ])
    expect(csv).toContain('"\'=HYPERLINK(""https://evil.example"",""Click"")"')
    expect(csv).toContain("\'+SUM(1,2)")
  })

  it('protects env=PROD even when protected boolean is false', () => {
    expect(isLabProtected({ protected: false, environment: 'PROD' as never })).toBe(true)
  })

  it('sanitizes shell comment newlines, backticks, and invalid region/env in generated runbooks', () => {
    const { labs } = createSeedDemoData(Date.parse('2026-12-26T12:00:00Z'))
    const tainted = {
      ...labs[0],
      name: 'Demo Lab\nrm -rf / # $(whoami) `id`',
      region: 'eu-west-1; curl evil.test',
      environment: 'dev; echo pwn' as never,
    }
    const runbook = generateTeardownRunbook(tainted)
    expect(runbook.awsCliDryRun).not.toContain('\nrm -rf /')
    expect(runbook.awsCliDryRun).not.toContain('curl evil.test')
    expect(runbook.awsCliDryRun).not.toContain('echo pwn')
    expect(runbook.awsCliDryRun).toContain('--region eu-west-1')
    expect(runbook.awsCliDryRun).toContain('Key=env,Values=sandbox')
  })

  it('clamps extended TTL hours to the PostgreSQL 720h CHECK ceiling', () => {
    expect(clampExtendedTtl(6, 4)).toBe(10)
    expect(clampExtendedTtl(718, 4)).toBe(MAX_TTL_HOURS)
    expect(clampExtendedTtl(720, 24)).toBe(MAX_TTL_HOURS)
  })
})
