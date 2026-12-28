import { useEffect, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { AWS_REGIONS, RESOURCE_CATALOG } from '../data/catalog'
import { calculateCostBreakdown } from '../lib/estimator'
import type { AwsResourceId, LabEnvironment, LabResourceSelection } from '../types/lab'

export interface NewLabDraft {
  name: string
  environment: LabEnvironment
  region: string
  ownerLabel: string
  blueprintId?: string | null
  ttlHours: number
  protected: boolean
  budgetUsd: number
  assumeFreeTier?: boolean
  resources: LabResourceSelection[]
  notes: string
}

interface NewLabModalProps {
  initialDraft?: Partial<NewLabDraft>
  onSubmit: (draft: NewLabDraft, estimatedMonthlyUsd: number) => void
  onClose: () => void
}

export function NewLabModal({ initialDraft, onSubmit, onClose }: NewLabModalProps) {
  const [name, setName] = useState(initialDraft?.name ?? '')
  const [environment, setEnvironment] = useState<LabEnvironment>(initialDraft?.environment ?? 'dev')
  const [region, setRegion] = useState(initialDraft?.region ?? 'eu-west-1')
  const [ownerLabel, setOwnerLabel] = useState(initialDraft?.ownerLabel ?? 'Personal AWS Lab')
  const [ttlHours, setTtlHours] = useState(initialDraft?.ttlHours ?? 6)
  const [budgetUsd, setBudgetUsd] = useState(initialDraft?.budgetUsd ?? 5)
  const [assumeFreeTier, setAssumeFreeTier] = useState(initialDraft?.assumeFreeTier ?? true)
  const [protectedFlag, setProtectedFlag] = useState(initialDraft?.protected ?? false)
  const [notes, setNotes] = useState(initialDraft?.notes ?? '')

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const initialMap = Object.fromEntries(
    (initialDraft?.resources ?? [{ resourceId: 'ec2-t4g-micro', quantity: 1 }]).map((r) => [
      r.resourceId,
      r.quantity,
    ]),
  ) as Partial<Record<AwsResourceId, number>>

  const [counts, setCounts] = useState<Partial<Record<AwsResourceId, number>>>(initialMap)

  const resources: LabResourceSelection[] = Object.entries(counts)
    .filter(([, q]) => (q ?? 0) > 0)
    .map(([id, q]) => ({ resourceId: id as AwsResourceId, quantity: q ?? 0 }))

  const breakdown = calculateCostBreakdown(resources, assumeFreeTier)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || resources.length === 0) return
    onSubmit(
      {
        name: name.trim(),
        environment,
        region,
        ownerLabel: ownerLabel.trim(),
        blueprintId: initialDraft?.blueprintId ?? null,
        ttlHours,
        protected: protectedFlag || environment === 'prod',
        budgetUsd,
        resources,
        notes: notes.trim(),
      },
      breakdown.monthlyWithFreeTierUsd,
    )
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Track New AWS Lab Session" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">Track New AWS Lab Session</h3>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close">
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-grid">
            <div className="field full">
              <label htmlFor="lab-name">Lab / Workshop Name</label>
              <input
                id="lab-name"
                className="input"
                maxLength={120}
                placeholder="e.g. Terraform VPC + SSM Workshop"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="lab-env">Environment Tag</label>
              <select
                id="lab-env"
                className="select"
                value={environment}
                onChange={(e) => setEnvironment(e.target.value as LabEnvironment)}
              >
                <option value="dev">dev</option>
                <option value="workshop">workshop</option>
                <option value="sandbox">sandbox</option>
                <option value="prod">prod (auto-protected)</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="lab-region">AWS Region</label>
              <select
                id="lab-region"
                className="select"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
              >
                {AWS_REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="lab-ttl">Auto-Expiry TTL (hours)</label>
              <select
                id="lab-ttl"
                className="select"
                value={ttlHours}
                onChange={(e) => setTtlHours(Number(e.target.value))}
              >
                <option value={2}>2 hours (EKS / NAT sprint)</option>
                <option value={4}>4 hours (Workshop demo)</option>
                <option value={6}>6 hours (Daily lab)</option>
                <option value={24}>24 hours (Overnight test)</option>
                <option value={72}>72 hours (Hackathon weekend)</option>
                <option value={168}>7 days (Project sprint)</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="lab-budget">Budget Cap (USD)</label>
              <input
                id="lab-budget"
                className="input mono"
                type="number"
                min={0}
                step={1}
                value={budgetUsd}
                onChange={(e) => setBudgetUsd(Math.max(0, Number(e.target.value) || 0))}
              />
            </div>

            <div className="field full">
              <label htmlFor="lab-owner">Owner / Team / Course</label>
              <input
                id="lab-owner"
                className="input"
                maxLength={120}
                placeholder="e.g. Cloud Club — Sprint 2"
                value={ownerLabel}
                onChange={(e) => setOwnerLabel(e.target.value)}
              />
            </div>

            <div className="field full">
              <label>Resources Provisioned</label>
              <div style={{ display: 'grid', gap: '0.4rem', maxHeight: '210px', overflowY: 'auto' }}>
                {RESOURCE_CATALOG.map((item) => {
                  const qty = counts[item.id] ?? 0
                  return (
                    <div
                      key={item.id}
                      className={`catalog-row ${qty > 0 ? 'selected' : ''}`}
                      style={{ padding: '0.5rem 0.7rem' }}
                    >
                      <div style={{ fontSize: '0.82rem' }}>
                        <strong>{item.name}</strong>{' '}
                        <span className="mono" style={{ color: 'var(--text-muted)' }}>
                          (${item.monthlyUsd.toFixed(2)}/mo)
                        </span>
                      </div>
                      <div className="qty-control">
                        <button
                          type="button"
                          className="qty-btn"
                          onClick={() =>
                            setCounts((p) => ({ ...p, [item.id]: Math.max(0, (p[item.id] ?? 0) - 1) }))
                          }
                        >
                          -
                        </button>
                        <span className="qty-val">{qty}</span>
                        <button
                          type="button"
                          className="qty-btn"
                          onClick={() =>
                            setCounts((p) => ({ ...p, [item.id]: Math.min(20, (p[item.id] ?? 0) + 1) }))
                          }
                        >
                          +
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="field full">
              <label htmlFor="lab-notes">Teardown Notes</label>
              <textarea
                id="lab-notes"
                className="textarea"
                rows={2}
                maxLength={2000}
                placeholder="Reminder of stack name, Terraform directory, or special cleanup order..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <div className="field full" style={{ gap: '0.55rem' }}>
              <label className="toggle-line">
                <input
                  type="checkbox"
                  checked={assumeFreeTier}
                  onChange={(e) => setAssumeFreeTier(e.target.checked)}
                />
                Apply 12-Month AWS Free Tier allowance (1 base unit per eligible service)
              </label>
              <label className="toggle-line">
                <input
                  type="checkbox"
                  checked={protectedFlag || environment === 'prod'}
                  disabled={environment === 'prod'}
                  onChange={(e) => setProtectedFlag(e.target.checked)}
                />
                Enable production guardrail (blocks destructive teardown commands)
              </label>
            </div>
          </div>

          <div
            style={{
              marginTop: '1rem',
              paddingTop: '0.9rem',
              borderTop: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '1rem',
              flexWrap: 'wrap',
            }}
          >
            <div className="lab-meta">
              Est. monthly impact (after Free Tier):{' '}
              <strong className="mono" style={{ color: 'var(--accent)' }}>
                ${breakdown.monthlyWithFreeTierUsd.toFixed(2)}/mo
              </strong>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button type="button" className="btn" onClick={onClose}>
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={!name.trim() || resources.length === 0}
              >
                <Plus size={15} />
                Start Tracked Session
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
