import { useMemo, useState } from 'react'
import { AlertTriangle, Calculator, CheckCircle2, Rocket, ShieldAlert } from 'lucide-react'
import { RESOURCE_CATALOG } from '../data/catalog'
import { calculateCostBreakdown } from '../lib/estimator'
import type { AwsResourceId, LabResourceSelection } from '../types/lab'

interface CostEstimatorPanelProps {
  onLaunchTrackedLab: (
    resources: LabResourceSelection[],
    monthlyUsd: number,
    assumeFreeTier: boolean,
  ) => void
}

const DEFAULT_ESTIMATE: Record<AwsResourceId, number> = {
  'amplify-gen3-basic': 0,
  'lambda-always-free': 0,
  's3-standard': 1,
  'ec2-t4g-micro': 1,
  'ebs-gp3-20gb': 1,
  'elastic-ip-idle': 1,
  'rds-t4g-micro': 0,
  alb: 0,
  'eks-cluster': 0,
  'ecs-fargate-task': 0,
  'ec2-t3-medium': 0,
  'nat-gateway': 1,
}

export function CostEstimatorPanel({ onLaunchTrackedLab }: CostEstimatorPanelProps) {
  const [counts, setCounts] = useState<Record<AwsResourceId, number>>(DEFAULT_ESTIMATE)
  const [assumeFreeTier, setAssumeFreeTier] = useState(true)

  const selections: LabResourceSelection[] = useMemo(
    () =>
      Object.entries(counts)
        .filter(([, qty]) => qty > 0)
        .map(([id, qty]) => ({ resourceId: id as AwsResourceId, quantity: qty })),
    [counts],
  )

  const breakdown = useMemo(
    () => calculateCostBreakdown(selections, assumeFreeTier),
    [selections, assumeFreeTier],
  )

  const adjust = (id: AwsResourceId, delta: number) => {
    setCounts((prev) => ({
      ...prev,
      [id]: Math.max(0, Math.min(20, (prev[id] ?? 0) + delta)),
    }))
  }

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Pre-Flight AWS Cost & Free-Tier Trap Simulator</h2>
          <p className="panel-desc">
            Select the resources you plan to spin up before running Terraform or clicking Launch in AWS Console.
          </p>
        </div>
        <label className="toggle-line">
          <input
            type="checkbox"
            checked={assumeFreeTier}
            onChange={(e) => setAssumeFreeTier(e.target.checked)}
          />
          Account is within 12-Month AWS Free Tier
        </label>
      </div>

      <div className="estimator-grid">
        <div className="catalog-list">
          {RESOURCE_CATALOG.map((item) => {
            const qty = counts[item.id] ?? 0
            return (
              <div key={item.id} className={`catalog-row ${qty > 0 ? 'selected' : ''}`}>
                <div>
                  <div className="catalog-title">
                    <span>{item.name}</span>
                    <span className={`badge ${item.freeTierEligible ? 'torn_down' : 'expired'}`}>
                      {item.freeTierEligible ? 'Free-Tier Eligible' : 'Not Free Tier'}
                    </span>
                  </div>
                  <div className="catalog-sub">
                    <span className="mono">${item.monthlyUsd.toFixed(2)}/mo</span> · {item.freeTierLimitNote}
                  </div>
                </div>
                <div className="qty-control">
                  <button
                    type="button"
                    className="qty-btn"
                    aria-label={`Decrease ${item.name}`}
                    onClick={() => adjust(item.id, -1)}
                  >
                    -
                  </button>
                  <span className="qty-val">{qty}</span>
                  <button
                    type="button"
                    className="qty-btn"
                    aria-label={`Increase ${item.name}`}
                    onClick={() => adjust(item.id, 1)}
                  >
                    +
                  </button>
                </div>
              </div>
            )
          })}
        </div>

        <div className="summary-box">
          <div className="kpi-label">
            <span>Projected Monthly Bill</span>
            <Calculator size={15} />
          </div>
          <div
            className={`cost-big ${
              breakdown.riskLevel === 'high'
                ? 'danger'
                : breakdown.riskLevel === 'moderate'
                  ? 'warn'
                  : 'safe'
            }`}
          >
            ${breakdown.monthlyWithFreeTierUsd.toFixed(2)}
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 400 }}>/mo</span>
          </div>
          <div className="lab-meta">
            Hourly burn: <span className="mono">${breakdown.hourlyGrossUsd.toFixed(4)}/hr</span> · Gross before
            Free Tier: <span className="mono">${breakdown.monthlyGrossUsd.toFixed(2)}/mo</span>
          </div>
          {breakdown.freeTierCoveredMonthlyUsd > 0 && (
            <div className="lab-meta" style={{ color: '#6ee7b7', marginTop: '0.35rem' }}>
              Free Tier offsets ~${breakdown.freeTierCoveredMonthlyUsd.toFixed(2)}/mo (single-unit allowance).
            </div>
          )}

          <div style={{ marginTop: '0.9rem' }}>
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%' }}
              disabled={selections.length === 0}
              onClick={() =>
                onLaunchTrackedLab(selections, breakdown.monthlyWithFreeTierUsd, assumeFreeTier)
              }
            >
              <Rocket size={15} />
              Track This Stack as a Lab Session
            </button>
          </div>

          <div style={{ marginTop: '1rem' }}>
            <div className="kpi-label">
              <span>Guardrail Findings ({breakdown.warnings.length})</span>
              {breakdown.warnings.length > 0 ? <ShieldAlert size={15} /> : <CheckCircle2 size={15} />}
            </div>

            {breakdown.warnings.length === 0 ? (
              <div className="warning-card info">
                <div className="warning-title">No non-Free-Tier bill traps detected</div>
                <div>Selected resources stay inside standard Free Tier limits if torn down on schedule.</div>
              </div>
            ) : (
              breakdown.warnings.map((w) => (
                <div key={w.resourceId} className={`warning-card ${w.severity}`}>
                  <div className="warning-title" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <AlertTriangle size={14} />
                    <span>{w.title}</span>
                  </div>
                  <div>{w.detail}</div>
                  <div className="warning-alt">
                    <strong>Safer move:</strong> {w.alternative}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
