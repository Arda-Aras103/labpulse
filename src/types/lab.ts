export type AwsResourceId =
  | 'ec2-t4g-micro'
  | 'ec2-t3-medium'
  | 'nat-gateway'
  | 'elastic-ip-idle'
  | 'ebs-gp3-20gb'
  | 'rds-t4g-micro'
  | 'alb'
  | 'eks-cluster'
  | 'ecs-fargate-task'
  | 's3-standard'
  | 'lambda-always-free'
  | 'amplify-gen3-basic'

export type LabEnvironment = 'dev' | 'workshop' | 'sandbox' | 'prod'
export type LabPersistedStatus = 'running' | 'torn_down'
export type LabLifecycleState = 'running' | 'expiring_soon' | 'expired' | 'torn_down'

export interface ResourceCatalogItem {
  id: AwsResourceId
  name: string
  service: string
  unitLabel: string
  hourlyUsd: number
  monthlyUsd: number
  freeTierEligible: boolean
  freeTierLimitNote: string
  trapWarning?: string
  saferAlternative?: string
  cliService: 'ec2' | 'vpc' | 'rds' | 'elbv2' | 'eks' | 'ecs' | 's3' | 'lambda' | 'amplify'
}

export interface LabResourceSelection {
  resourceId: AwsResourceId
  quantity: number
}

export interface LabSession {
  id: string
  name: string
  environment: LabEnvironment
  region: string
  ownerLabel: string
  blueprintId?: string | null
  ttlHours: number
  startedAt: string
  expiresAt: string
  status: LabPersistedStatus
  protected: boolean
  budgetUsd: number
  estimatedMonthlyUsd: number
  resources: LabResourceSelection[]
  notes: string
  tornDownAt?: string | null
  createdAt: string
}

export interface TeardownEvent {
  id: string
  labSessionId?: string | null
  labName: string
  action: 'created' | 'extended' | 'torn_down' | 'protected_block'
  preventedMonthlyUsd: number
  summary: string
  createdAt: string
}

export interface GuardrailWarning {
  resourceId: AwsResourceId
  severity: 'critical' | 'warning' | 'info'
  title: string
  detail: string
  alternative: string
  monthlyImpactUsd: number
}

export interface CostBreakdown {
  hourlyGrossUsd: number
  monthlyGrossUsd: number
  monthlyWithFreeTierUsd: number
  freeTierCoveredMonthlyUsd: number
  warnings: GuardrailWarning[]
  riskLevel: 'safe' | 'moderate' | 'high'
}

export interface WorkshopBlueprint {
  id: string
  name: string
  category: string
  summary: string
  recommendedTtlHours: number
  defaultRegion: string
  environment: LabEnvironment
  resources: LabResourceSelection[]
  checklist: string[]
}

export interface AuthUser {
  id: string
  email: string
  name: string
}

export interface TeardownRunbook {
  blockedByGuardrail: boolean
  guardrailMessage?: string
  awsCliDryRun: string
  awsCliCleanup: string
  terraformSteps: string
  verificationCommand: string
}
