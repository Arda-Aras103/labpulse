import { Download, RotateCcw } from 'lucide-react'
import { exportReportCsv } from '../lib/estimator'
import type { LabSession, TeardownEvent } from '../types/lab'

interface AuditLogPanelProps {
  labs: LabSession[]
  events: TeardownEvent[]
  isLocalSandbox: boolean
  onResetDemo: () => void
}

export function AuditLogPanel({ labs, events, isLocalSandbox, onResetDemo }: AuditLogPanelProps) {
  const handleDownloadCsv = () => {
    const csv = exportReportCsv(labs)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `labpulse-audit-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const badgeClass: Record<TeardownEvent['action'], string> = {
    created: 'running',
    extended: 'expiring_soon',
    torn_down: 'torn_down',
    protected_block: 'expired',
  }

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Teardown Audit Log & Prevented Waste</h2>
          <p className="panel-desc">
            Every lab creation, TTL extension, production guardrail block, and verified teardown is logged.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm" onClick={handleDownloadCsv}>
            <Download size={14} />
            Export CSV Report
          </button>
          {isLocalSandbox && (
            <button type="button" className="btn btn-sm" onClick={onResetDemo}>
              <RotateCcw size={14} />
              Reset Demo Data
            </button>
          )}
        </div>
      </div>

      {events.length === 0 ? (
        <div style={{ padding: '2rem 1rem', textAlign: 'center', color: 'var(--text-muted)' }}>
          No audit events yet. Create or tear down a lab session to record FinOps history.
        </div>
      ) : (
        <div className="audit-list">
          {events.map((evt) => (
            <div key={evt.id} className="audit-row">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span className={`badge ${badgeClass[evt.action]}`}>{evt.action}</span>
                  <strong>{evt.labName}</strong>
                </div>
                <div className="lab-meta" style={{ marginTop: '0.3rem' }}>
                  {evt.summary}
                </div>
              </div>
              <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                {evt.preventedMonthlyUsd > 0 && (
                  <div className="mono" style={{ color: '#34d399', fontWeight: 600 }}>
                    Saved ${evt.preventedMonthlyUsd.toFixed(2)}/mo
                  </div>
                )}
                <div className="lab-meta mono">
                  {new Date(evt.createdAt).toLocaleString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
