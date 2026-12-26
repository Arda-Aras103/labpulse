import { useEffect, useState } from 'react'
import { Check, Copy, ShieldAlert, Terminal, X } from 'lucide-react'
import { generateTeardownRunbook } from '../lib/estimator'
import type { LabSession } from '../types/lab'

interface RunbookModalProps {
  lab: LabSession
  onClose: () => void
}

export function RunbookModal({ lab, onClose }: RunbookModalProps) {
  const runbook = generateTeardownRunbook(lab)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [copyError, setCopyError] = useState(false)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const copyBlock = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopyError(false)
      setCopiedKey(key)
      setTimeout(() => setCopiedKey(null), 1800)
    } catch {
      setCopiedKey(null)
      setCopyError(true)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={`Teardown Runbook — ${lab.name}`} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Terminal size={18} color="var(--accent)" />
            <h3 className="modal-title">Teardown Runbook — {lab.name}</h3>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close">
            <X size={15} />
          </button>
        </div>

        {copyError && (
          <div className="warning-card info" style={{ marginTop: 0, marginBottom: '0.75rem' }}>
            Clipboard access was blocked by the browser. Select and copy the command block manually.
          </div>
        )}

        {runbook.blockedByGuardrail && (
          <div className="warning-card critical" style={{ marginTop: 0, marginBottom: '0.9rem' }}>
            <div className="warning-title" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <ShieldAlert size={15} />
              Production Guardrail Triggered
            </div>
            <div>{runbook.guardrailMessage}</div>
          </div>
        )}

        <div className="code-header">
          <span>1. Read-Only Dry-Run Audit ({lab.region})</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => copyBlock('dry', runbook.awsCliDryRun)}
          >
            {copiedKey === 'dry' ? <Check size={13} /> : <Copy size={13} />}
            {copiedKey === 'dry' ? 'Copied' : 'Copy'}
          </button>
        </div>
        <pre className="code-block">{runbook.awsCliDryRun}</pre>

        <div className="code-header">
          <span>2. AWS CLI Cleanup Commands</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => copyBlock('clean', runbook.awsCliCleanup)}
          >
            {copiedKey === 'clean' ? <Check size={13} /> : <Copy size={13} />}
            {copiedKey === 'clean' ? 'Copied' : 'Copy'}
          </button>
        </div>
        <pre className="code-block">{runbook.awsCliCleanup}</pre>

        <div className="code-header">
          <span>3. Terraform Safe Destroy Sequence</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => copyBlock('tf', runbook.terraformSteps)}
          >
            {copiedKey === 'tf' ? <Check size={13} /> : <Copy size={13} />}
            {copiedKey === 'tf' ? 'Copied' : 'Copy'}
          </button>
        </div>
        <pre className="code-block">{runbook.terraformSteps}</pre>

        <div className="code-header">
          <span>4. Post-Teardown Zero-Leak Check</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => copyBlock('verify', runbook.verificationCommand)}
          >
            {copiedKey === 'verify' ? <Check size={13} /> : <Copy size={13} />}
            {copiedKey === 'verify' ? 'Copied' : 'Copy'}
          </button>
        </div>
        <pre className="code-block">{runbook.verificationCommand}</pre>
      </div>
    </div>
  )
}
