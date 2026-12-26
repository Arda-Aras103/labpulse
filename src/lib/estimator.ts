import { RESOURCE_BY_ID } from '../data/catalog'
import type {
  CostBreakdown,
  GuardrailWarning,
  LabLifecycleState,
  LabResourceSelection,
  LabSession,
  TeardownEvent,
  TeardownRunbook,
} from '../types/lab'

export const MAX_TTL_HOURS = 720

const AWS_REGION_RE = /^[a-z]{2}(?:-[a-z]+)+-\d+$/
const VALID_ENVS = new Set(['dev', 'workshop', 'sandbox', 'prod'])

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function sanitizeShellComment(value: string): string {
  return value.replace(/[\r\n\u0000-\u001f`$"\\]/g, ' ').replace(/\s+/g, ' ').trim() || 'unnamed-lab'
}

function sanitizeAwsRegion(region: string): string {
  const trimmed = region.trim()
  return AWS_REGION_RE.test(trimmed) ? trimmed : 'eu-west-1'
}

function sanitizeEnvironment(env: string): string {
  const normalized = env.trim().toLowerCase()
  return VALID_ENVS.has(normalized) ? normalized : 'sandbox'
}

export function clampExtendedTtl(currentTtlHours: number, extraHours: number): number {
  const safeCurrent = Number.isFinite(currentTtlHours) ? Math.max(1, Math.round(currentTtlHours)) : 1
  const safeExtra = Number.isFinite(extraHours) ? Math.max(0, Math.round(extraHours)) : 0
  return Math.min(MAX_TTL_HOURS, safeCurrent + safeExtra)
}

export function isLabProtected(lab: Pick<LabSession, 'protected' | 'environment'>): boolean {
  return Boolean(lab.protected) || lab.environment.trim().toLowerCase() === 'prod'
}

export function calculateCostBreakdown(
  resources: LabResourceSelection[],
  assumeFreeTierEligible: boolean,
): CostBreakdown {
  let hourlyGross = 0
  let monthlyGross = 0
  let monthlyWithFreeTier = 0
  const warnings: GuardrailWarning[] = []

  for (const selection of resources) {
    if (selection.quantity <= 0) continue
    const item = RESOURCE_BY_ID[selection.resourceId]
    if (!item) continue

    const itemHourly = item.hourlyUsd * selection.quantity
    const itemMonthly = item.monthlyUsd * selection.quantity
    hourlyGross += itemHourly
    monthlyGross += itemMonthly

    // Standard 12-Month AWS Free Tier covers up to 1 base unit (e.g. 750h/mo EC2/RDS/ALB or 20 GiB EBS / 5 GB S3)
    const billableQty =
      assumeFreeTierEligible && item.freeTierEligible
        ? Math.max(0, selection.quantity - 1)
        : selection.quantity
    const billableMonthly = item.monthlyUsd * billableQty
    monthlyWithFreeTier += billableMonthly

    if (!item.freeTierEligible && itemMonthly > 0) {
      warnings.push({
        resourceId: item.id,
        severity: itemMonthly >= 25 ? 'critical' : 'warning',
        title: `${item.name} (${selection.quantity}x) is not Free Tier eligible`,
        detail: item.trapWarning ?? item.freeTierLimitNote,
        alternative: item.saferAlternative ?? 'Set a short TTL and destroy immediately after use.',
        monthlyImpactUsd: round2(itemMonthly),
      })
    } else if (item.trapWarning && (selection.quantity > 1 || !assumeFreeTierEligible)) {
      warnings.push({
        resourceId: item.id,
        severity: 'info',
        title: `${item.name} (${selection.quantity}x) cleanup reminder`,
        detail: item.trapWarning,
        alternative: item.saferAlternative ?? 'Confirm removal in AWS Console after stopping labs.',
        monthlyImpactUsd: round2(billableMonthly > 0 ? billableMonthly : itemMonthly),
      })
    }
  }

  warnings.sort((a, b) => b.monthlyImpactUsd - a.monthlyImpactUsd)

  const effectiveMonthly = round2(monthlyWithFreeTier)
  const riskLevel: CostBreakdown['riskLevel'] =
    effectiveMonthly >= 30 || warnings.some((w) => w.severity === 'critical')
      ? 'high'
      : effectiveMonthly >= 5 || warnings.length > 0
        ? 'moderate'
        : 'safe'

  return {
    hourlyGrossUsd: round2(hourlyGross),
    monthlyGrossUsd: round2(monthlyGross),
    monthlyWithFreeTierUsd: effectiveMonthly,
    freeTierCoveredMonthlyUsd: round2(Math.max(0, monthlyGross - monthlyWithFreeTier)),
    warnings,
    riskLevel,
  }
}

export function getLabLifecycle(
  lab: Pick<LabSession, 'status' | 'expiresAt'>,
  nowMs = Date.now(),
): {
  state: LabLifecycleState
  remainingMs: number
  label: string
} {
  if (lab.status === 'torn_down') {
    return { state: 'torn_down', remainingMs: 0, label: 'Torn down' }
  }

  const expiresMs = Date.parse(lab.expiresAt)
  const remainingMs = Number.isFinite(expiresMs) ? expiresMs - nowMs : 0

  if (remainingMs <= 0) {
    const overdueMin = Math.max(1, Math.round(Math.abs(remainingMs) / 60_000))
    const hours = Math.floor(overdueMin / 60)
    const mins = overdueMin % 60
    const formatted = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`
    return {
      state: 'expired',
      remainingMs,
      label: `Overdue by ${formatted}`,
    }
  }

  const totalMin = Math.max(1, Math.round(remainingMs / 60_000))
  const days = Math.floor(totalMin / 1440)
  const hours = Math.floor((totalMin % 1440) / 60)
  const mins = totalMin % 60
  const formatted =
    days > 0 ? `${days}d ${hours}h left` : hours > 0 ? `${hours}h ${mins}m left` : `${mins}m left`

  const state: LabLifecycleState = remainingMs <= 2 * 3_600_000 ? 'expiring_soon' : 'running'
  return { state, remainingMs, label: formatted }
}

export function generateTeardownRunbook(lab: LabSession): TeardownRunbook {
  const r = sanitizeAwsRegion(lab.region)
  const env = sanitizeEnvironment(lab.environment)
  const safeName = sanitizeShellComment(lab.name)

  if (isLabProtected(lab)) {
    return {
      blockedByGuardrail: true,
      guardrailMessage:
        'Teardown commands are blocked because this session is marked protected or env=prod. Remove protection explicitly only after verifying no production traffic depends on it.',
      awsCliDryRun: `# Guardrail active: env=${env}, protected=${String(lab.protected)}\n# Read-only tag inspection only:\naws resourcegroupstaggingapi get-resources --region ${r} --tag-filters Key=env,Values=${env}`,
      awsCliCleanup: '# Blocked by LabPulse prod guardrail. No destructive commands emitted.',
      terraformSteps: `# Inspect state safely without destroying:\nterraform plan -refresh-only`,
      verificationCommand: `aws ec2 describe-addresses --region ${r} --query "Addresses[?AssociationId==null && NetworkInterfaceId==null].[AllocationId,PublicIp]" --output table`,
    }
  }

  const resourceIds = new Set(lab.resources.filter((x) => x.quantity > 0).map((x) => x.resourceId))
  const dryRunLines: string[] = [
    `# 1) Read-only audit for "${safeName}" (${r})`,
    `aws resourcegroupstaggingapi get-resources --region ${r} --tag-filters Key=env,Values=${env} --output table`,
  ]
  const cleanupLines: string[] = [
    `# Review IDs from the dry-run audit above before executing cleanup in ${r}`,
  ]

  if (resourceIds.has('nat-gateway')) {
    dryRunLines.push(
      `aws ec2 describe-nat-gateways --region ${r} --filter Name=state,Values=available --query "NatGateways[*].[NatGatewayId,VpcId,NatGatewayAddresses[0].AllocationId]" --output table`,
    )
    cleanupLines.push(
      `# Delete NAT Gateway first, then release its Elastic IP once state=deleted`,
      `aws ec2 delete-nat-gateway --region ${r} --nat-gateway-id <NAT_GW_ID>`,
    )
  }

  if (resourceIds.has('elastic-ip-idle') || resourceIds.has('nat-gateway')) {
    dryRunLines.push(
      `aws ec2 describe-addresses --region ${r} --query "Addresses[?AssociationId==null && NetworkInterfaceId==null].[AllocationId,PublicIp]" --output table`,
    )
    cleanupLines.push(`aws ec2 release-address --region ${r} --allocation-id <EIP_ALLOC_ID>`)
  }

  if (resourceIds.has('ec2-t4g-micro') || resourceIds.has('ec2-t3-medium')) {
    dryRunLines.push(
      `aws ec2 describe-instances --region ${r} --filters Name=instance-state-name,Values=running,stopped Name=tag:env,Values=${env} --query "Reservations[*].Instances[*].[InstanceId,InstanceType,State.Name]" --output table`,
    )
    cleanupLines.push(
      `aws ec2 terminate-instances --region ${r} --instance-ids <INSTANCE_ID> --dry-run`,
      `aws ec2 terminate-instances --region ${r} --instance-ids <INSTANCE_ID>`,
    )
  }

  if (resourceIds.has('ebs-gp3-20gb')) {
    dryRunLines.push(
      `aws ec2 describe-volumes --region ${r} --filters Name=status,Values=available --query "Volumes[*].[VolumeId,Size,VolumeType]" --output table`,
    )
    cleanupLines.push(`aws ec2 delete-volume --region ${r} --volume-id <VOLUME_ID>`)
  }

  if (resourceIds.has('eks-cluster')) {
    dryRunLines.push(`aws eks list-clusters --region ${r} --output table`)
    cleanupLines.push(
      `# Delete K8s LoadBalancer Services/Ingress before deleting nodegroups & cluster`,
      `aws eks delete-cluster --region ${r} --name <CLUSTER_NAME>`,
    )
  }

  if (resourceIds.has('ecs-fargate-task')) {
    dryRunLines.push(`aws ecs list-clusters --region ${r} --output table`)
    cleanupLines.push(
      `aws ecs update-service --region ${r} --cluster <CLUSTER> --service <SERVICE> --desired-count 0`,
    )
  }

  if (resourceIds.has('rds-t4g-micro')) {
    dryRunLines.push(
      `aws rds describe-db-instances --region ${r} --query "DBInstances[*].[DBInstanceIdentifier,DBInstanceClass,DBInstanceStatus]" --output table`,
    )
    cleanupLines.push(
      `aws rds delete-db-instance --region ${r} --db-instance-identifier <DB_ID> --skip-final-snapshot`,
    )
  }

  if (resourceIds.has('alb')) {
    dryRunLines.push(
      `aws elbv2 describe-load-balancers --region ${r} --query "LoadBalancers[*].[LoadBalancerName,LoadBalancerArn]" --output table`,
    )
    cleanupLines.push(`aws elbv2 delete-load-balancer --region ${r} --load-balancer-arn <ALB_ARN>`)
  }

  if (cleanupLines.length === 1) {
    cleanupLines.push(
      `# Zero billable compute/VPC resources detected. Verify Amplify preview environments if no longer needed:`,
      `aws amplifygen3 app list --region ${r}`,
    )
  }

  return {
    blockedByGuardrail: false,
    awsCliDryRun: dryRunLines.join('\n'),
    awsCliCleanup: cleanupLines.join('\n'),
    terraformSteps: [
      `# Preview destruction plan before applying:`,
      `terraform plan -destroy -out=tfdestroy.plan`,
      `# Execute clean teardown:`,
      `terraform apply tfdestroy.plan && rm -f tfdestroy.plan`,
    ].join('\n'),
    verificationCommand: [
      `# Post-teardown leak verification (zero orphaned EIPs or available EBS volumes):`,
      `aws ec2 describe-addresses --region ${r} --query "Addresses[?AssociationId==null && NetworkInterfaceId==null]" --output json`,
      `aws ec2 describe-volumes --region ${r} --filters Name=status,Values=available --query "Volumes[*].VolumeId" --output json`,
    ].join('\n'),
  }
}

export interface DashboardMetrics {
  activeLabs: number
  overdueLabs: number
  expiringSoonLabs: number
  activeMonthlyBurnUsd: number
  preventedMonthlyWasteUsd: number
  safetyScore: number
}

export function buildSummaryMetrics(
  labs: LabSession[],
  events: TeardownEvent[],
  nowMs = Date.now(),
): DashboardMetrics {
  let activeLabs = 0
  let overdueLabs = 0
  let expiringSoonLabs = 0
  let activeMonthlyBurnUsd = 0

  for (const lab of labs) {
    const lc = getLabLifecycle(lab, nowMs)
    if (lc.state === 'torn_down') continue
    activeLabs += 1
    activeMonthlyBurnUsd += lab.estimatedMonthlyUsd
    if (lc.state === 'expired') overdueLabs += 1
    if (lc.state === 'expiring_soon') expiringSoonLabs += 1
  }

  const preventedMonthlyWasteUsd = events
    .filter((e) => e.action === 'torn_down')
    .reduce((acc, e) => acc + e.preventedMonthlyUsd, 0)

  let score = 100
  score -= overdueLabs * 28
  score -= expiringSoonLabs * 10
  if (activeMonthlyBurnUsd > 50) score -= 18
  else if (activeMonthlyBurnUsd > 15) score -= 8
  const safetyScore = Math.max(10, Math.min(100, Math.round(score)))

  return {
    activeLabs,
    overdueLabs,
    expiringSoonLabs,
    activeMonthlyBurnUsd: round2(activeMonthlyBurnUsd),
    preventedMonthlyWasteUsd: round2(preventedMonthlyWasteUsd),
    safetyScore,
  }
}

function csvEscape(value: string | number | boolean): string {
  let s = String(value)
  // Neutralize spreadsheet formula injection (=, +, -, @, tab, CR)
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`
  }
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`
  }
  return s
}

export function exportReportCsv(labs: LabSession[]): string {
  const headers = [
    'Name',
    'Environment',
    'Region',
    'Owner',
    'Status',
    'Protected',
    'TTL Hours',
    'Expires At',
    'Estimated Monthly USD',
    'Budget USD',
  ]
  const rows = labs.map((l) =>
    [
      l.name,
      l.environment,
      l.region,
      l.ownerLabel,
      l.status,
      isLabProtected(l),
      l.ttlHours,
      l.expiresAt,
      l.estimatedMonthlyUsd.toFixed(2),
      l.budgetUsd.toFixed(2),
    ]
      .map(csvEscape)
      .join(','),
  )
  return [headers.join(','), ...rows].join('\n')
}
