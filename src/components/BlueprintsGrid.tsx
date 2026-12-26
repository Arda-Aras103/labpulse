import { Layers, Rocket } from 'lucide-react'
import { RESOURCE_BY_ID, WORKSHOP_BLUEPRINTS } from '../data/catalog'
import { calculateCostBreakdown } from '../lib/estimator'
import type { WorkshopBlueprint } from '../types/lab'

interface BlueprintsGridProps {
  onUseBlueprint: (blueprint: WorkshopBlueprint) => void
}

export function BlueprintsGrid({ onUseBlueprint }: BlueprintsGridProps) {
  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Workshop & Lab Blueprints</h2>
          <p className="panel-desc">
            Start from pre-audited AWS architectures with recommended TTL windows and pre-teardown checklists.
          </p>
        </div>
      </div>

      <div className="blueprint-grid">
        {WORKSHOP_BLUEPRINTS.map((bp) => {
          const cost = calculateCostBreakdown(bp.resources, true)
          return (
            <div key={bp.id} className="blueprint-card">
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <span className="badge running">
                    <Layers size={12} />
                    {bp.category}
                  </span>
                  <span
                    className={`badge ${
                      cost.riskLevel === 'high'
                        ? 'expired'
                        : cost.riskLevel === 'moderate'
                          ? 'expiring_soon'
                          : 'torn_down'
                    }`}
                  >
                    ${cost.monthlyWithFreeTierUsd.toFixed(2)}/mo · TTL {bp.recommendedTtlHours}h
                  </span>
                </div>
                <h3 style={{ margin: '0.65rem 0 0.3rem', fontSize: '0.98rem' }}>{bp.name}</h3>
                <p className="panel-desc" style={{ marginTop: 0 }}>
                  {bp.summary}
                </p>

                <div className="tag-list" style={{ marginTop: '0.6rem' }}>
                  {bp.resources.map((r) => {
                    const item = RESOURCE_BY_ID[r.resourceId]
                    if (!item) return null
                    return (
                      <span key={r.resourceId} className={`resource-tag ${!item.freeTierEligible ? 'trap' : ''}`}>
                        {r.quantity}x {item.name}
                      </span>
                    )
                  })}
                </div>

                <ul className="checklist">
                  {bp.checklist.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ul>
              </div>

              <button type="button" className="btn btn-primary" onClick={() => onUseBlueprint(bp)}>
                <Rocket size={15} />
                Launch Tracked Lab from Blueprint
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
