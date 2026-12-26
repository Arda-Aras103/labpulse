import { useState } from 'react'
import { CheckCircle2, Clock, Shield, Terminal, Trash2 } from 'lucide-react'
import { RESOURCE_BY_ID } from '../data/catalog'
import { getLabLifecycle, isLabProtected } from '../lib/estimator'
import type { LabLifecycleState, LabSession } from '../types/lab'

interface LabTableProps {
  labs: LabSession[]
  nowMs: number
  onExtend: (lab: LabSession, hours: number) => void
  onMarkTornDown: (lab: LabSession) => void
  onDelete: (lab: LabSession) => void
  onOpenRunbook: (lab: LabSession) => void
}

type FilterKey = 'all' | 'active' | 'risk' | 'torn_down'

export function LabTable({
  labs,
  nowMs,
  onExtend,
  onMarkTornDown,
  onDelete,
  onOpenRunbook,
}: LabTableProps) {
  const [filter, setFilter] = useState<FilterKey>('all')

  const enriched = labs.map((lab) => ({
    lab,
    lifecycle: getLabLifecycle(lab, nowMs),
    protectedFlag: isLabProtected(lab),
  }))

  const filtered = enriched.filter(({ lifecycle }) => {
    if (filter === 'active') return lifecycle.state !== 'torn_down'
    if (filter === 'risk') return lifecycle.state === 'expired' || lifecycle.state === 'expiring_soon'
    if (filter === 'torn_down') return lifecycle.state === 'torn_down'
    return true
  })

  const stateLabel: Record<LabLifecycleState, string> = {
    running: 'Running',
    expiring_soon: 'Expiring Soon',
    expired: 'Overdue / Leak Risk',
    torn_down: 'Torn Down',
  }

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Active & Tracked AWS Lab Sessions</h2>
          <p className="panel-desc">
            Every lab gets a hard TTL, projected monthly burn rate, env=prod guardrail, and instant cleanup runbook.
          </p>
        </div>
        <div className="filter-row">
          {(
            [
              ['all', 'All'],
              ['active', 'Active'],
              ['risk', 'Expiring / Overdue'],
              ['torn_down', 'Torn Down'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`filter-chip ${filter === key ? 'active' : ''}`}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div style={{ padding: '2rem 1rem', textAlign: 'center', color: 'var(--text-muted)' }}>
          No lab sessions match this filter. Launch one from a blueprint or click "+ New Lab Session".
        </div>
      ) : (
        <div className="table-wrap">
          <table className="lab-table">
            <thead>
              <tr>
                <th>Lab Session & Resources</th>
                <th>Region / Env</th>
                <th>TTL Status</th>
                <th>Est. Monthly</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(({ lab, lifecycle, protectedFlag }) => (
                <tr key={lab.id}>
                  <td>
                    <div className="lab-name">
                      <span>{lab.name}</span>
                      {protectedFlag && (
                        <span className="badge prod">
                          <Shield size={12} />
                          Protected (env={lab.environment})
                        </span>
                      )}
                    </div>
                    <div className="lab-meta">
                      {lab.ownerLabel || 'Personal Lab'}
                      {lab.notes ? ` · ${lab.notes}` : ''}
                    </div>
                    <div className="tag-list">
                      {lab.resources.map((sel) => {
                        const info = RESOURCE_BY_ID[sel.resourceId]
                        if (!info) return null
                        return (
                          <span
                            key={sel.resourceId}
                            className={`resource-tag ${!info.freeTierEligible ? 'trap' : ''}`}
                          >
                            {sel.quantity}x {info.name}
                          </span>
                        )
                      })}
                    </div>
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <div className="mono" style={{ fontSize: '0.82rem' }}>
                      {lab.region}
                    </div>
                    <div className="lab-meta">env={lab.environment}</div>
                  </td>
                  <td>
                    <span className={`badge ${lifecycle.state}`}>{stateLabel[lifecycle.state]}</span>
                    <div className="lab-meta mono" style={{ marginTop: '0.32rem' }}>
                      {lifecycle.label}
                    </div>
                  </td>
                  <td>
                    <div
                      className="mono"
                      style={{
                        fontWeight: 600,
                        color:
                          lab.status === 'torn_down'
                            ? 'var(--text-dim)'
                            : lab.estimatedMonthlyUsd >= 30
                              ? '#fda4af'
                              : lab.estimatedMonthlyUsd > 0
                                ? '#fbbf24'
                                : '#6ee7b7',
                      }}
                    >
                      ${lab.estimatedMonthlyUsd.toFixed(2)}/mo
                    </div>
                    <div className="lab-meta">Budget cap: ${lab.budgetUsd.toFixed(0)}</div>
                  </td>
                  <td>
                    <div className="actions-cell">
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onOpenRunbook(lab)}
                        title="Open AWS CLI and Terraform teardown commands"
                      >
                        <Terminal size={13} />
                        Runbook
                      </button>
                      {lab.status === 'running' && (
                        <>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => onExtend(lab, 4)}
                            title="Extend TTL by 4 hours"
                          >
                            <Clock size={13} />
                            +4h
                          </button>
                          <button
                            type="button"
                            className={`btn btn-sm ${protectedFlag ? '' : 'btn-safe'}`}
                            onClick={() => onMarkTornDown(lab)}
                            title={
                              protectedFlag
                                ? 'Protected session — click to test guardrail'
                                : 'Confirm lab resources were torn down'
                            }
                          >
                            <CheckCircle2 size={13} />
                            Mark Clean
                          </button>
                        </>
                      )}
                      {!protectedFlag && (
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={() => onDelete(lab)}
                          title="Delete lab record"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
