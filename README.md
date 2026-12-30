# LabPulse — AWS Cloud Lab TTL Radar & Free-Tier Guardrails

**Category:** Workplace Efficiency · **Hackathon:** AWS Amplify Your Ideas Hackathon  
**Stack:** AWS Amplify Gen 3 (`amplify.jsonc`, Managed PostgreSQL 17 + Row Level Security, Built-in Auth), React 19, TypeScript, Vite, Vitest

LabPulse helps university cloud clubs, student builders, and engineering teams catch forgotten AWS lab resources before they turn into monthly bill shocks. It combines a pre-flight AWS Free-Tier trap simulator, live TTL countdown tracking, `env=prod` destructive guardrails, and copy-paste AWS CLI / Terraform teardown runbooks in a single web console built on the AWS Amplify Gen 3 Basic (Free) Plan.

## Why LabPulse Exists

Stopping an EC2 instance after a workshop does not stop AWS billing for:
- **NAT Gateways** (`~$32.85/mo` per AZ, never Free Tier)
- **Public IPv4 / Unassociated Elastic IPs** (`~$3.65/mo` each)
- **Unattached gp3 EBS Volumes** (`$0.08/GiB-month`)
- **Empty Amazon EKS Control Planes** (`$73.00/mo` with zero pods)

LabPulse puts the cost warning, TTL expiry clock, and region-scoped teardown commands in one place before and after every lab session.

## Demo

![LabPulse Guardrails & Verification Demo](assets/demo.gif)

## Architecture (AWS Amplify Gen 3)

```mermaid
flowchart LR
    UI["React + TypeScript SPA<br/>(Vite dist + spa_fallback)"] -->|"createClient(AMPLIFY_BACKEND_URL, PUBLISHABLE_KEY)"| GW["AWS Amplify Gen 3<br/>Auth & Data API"]
    GW -->|"Email/Password JWT"| AUTH["Amplify Gen 3 Auth"]
    GW -->|"RLS: (select auth.uid()) = owner_id"| PG["Managed PostgreSQL 17<br/>public.lab_sessions & public.teardown_events"]
    UI -.->|"Standalone Local Demo Fallback"| LS["Browser localStorage<br/>(Zero-Setup Judge Demo)"]
```

### Security & Amplify Gen 3 Best Practices Applied
- **Strict Row Level Security (RLS) & Append-Only Audit Log:** [`migrations/20261226111500_create_labpulse_tables.sql`](migrations/20261226111500_create_labpulse_tables.sql) and [`migrations/20261226194500_harden_rls_and_guardrails.sql`](migrations/20261226194500_harden_rls_and_guardrails.sql) enable RLS, wrap `auth.uid()` as `(select auth.uid())`, verify `lab_session_id` ownership on `teardown_events` inserts (closing cross-tenant FK existence probing), revoke `UPDATE`/`DELETE` on `teardown_events` for an append-only audit trail, and grant zero `anon` privileges.
- **Database-Level Prod Guardrail:** `env=prod` and `protected` sessions are enforced at both the React UI layer and PostgreSQL 17 (`CHECK` constraints + hardened `DELETE` RLS policy), blocking destructive teardown or deletion even on direct Data API calls.
- **Publishable Key Only in Browser:** `vite.config.ts` inlines only `AMPLIFY_BACKEND_URL` and `AMPLIFY_BACKEND_PUBLISHABLE_KEY` at build time. No `service_role` credentials or `.secrets/` ever touch browser bundles or Git.
- **Automated Two-User RLS Verification:** [`scripts/check-rls.mjs`](scripts/check-rls.mjs) validates owner isolation, `anon` rejection (`42501`), cross-tenant FK rejection (`WRITE_CONFLICT`), append-only audit enforcement, and `env=prod` DB guardrails via `@aws-amplifygen3/backend-client-js`.

## Key Features

1. **Active TTL Radar:** Live countdowns classifying labs into `Running`, `Expiring Soon (<2h)`, `Overdue / Leak Risk`, and `Torn Down`, with `+4h` extension and verified teardown tracking.
2. **Pre-Flight Cost & Free-Tier Trap Simulator:** Interactive estimator with 12 AWS lab resources, 12-Month Free Tier toggle, explicit warnings for non-Free-Tier traps (NAT Gateway, EKS, Elastic IP, Fargate), and safer alternatives.
3. **One-Click Teardown Runbooks:** Region-scoped read-only dry-run audits, AWS CLI cleanup commands, Terraform destroy steps, and post-teardown zero-leak verification queries.
4. **Workshop Blueprints:** 4 pre-audited starter templates (`Amplify Gen 3 Full-Stack`, `Bastionless SSM EC2`, `Multi-AZ VPC + ECS`, `EKS Sprint`) with recommended TTLs and pre-teardown checklists.
5. **Audit Log & CSV Export:** Tracks prevented monthly waste across teardowns and exports RFC-4180 CSV reports.

## AWS Agent Toolkit Amplify Skill Proof

Installed directly via the AWS CLI Agent Toolkit (`aws-cli 2.42.5`):

```bash
aws agent-toolkit add-skill --skill-name aws-amplify --agent opencode --region us-east-1
aws agent-toolkit list-installed-skills --region us-east-1
```

See [`docs/submission/amplify-skill-proof.md`](docs/submission/amplify-skill-proof.md) for the exact CLI output and how the `aws-amplify` v3 skill shaped `amplify.jsonc`, `migrations/`, and `@aws-amplifygen3/backend-client-js`.

## Local Quick Start ($0)

Prerequisites: Node.js 22.12+ and npm.

```bash
git clone https://github.com/Arda-Aras103/labpulse.git
cd labpulse
npm ci
npm test          # 11/11 FinOps estimator, sanitization & guardrail unit tests
npm run typecheck # Strict TypeScript check
npm run build     # Production Vite bundle -> dist/
npm run dev       # Starts interactive Local Demo Sandbox immediately
```

## Deploy Live to AWS Amplify Gen 3 (Basic Free Tier — $0/mo)

Requires AWS CLI v2 with the `amplifygen3` command group and active AWS credentials (`aws amplifygen3 app list`):

```bash
# 1. Verify AWS credentials and region
aws amplifygen3 app list --region eu-west-1

# 2. Deploy preview environment (provisions Managed Postgres + Auth + applies migrations/)
aws amplifygen3 deploy --region eu-west-1

# 3. Verify the preview URL, then promote to production when ready
aws amplifygen3 deploy -e production --region eu-west-1
```

## Projected Running Costs

| Component | Tier | Est. Monthly Cost |
| :--- | :--- | :--- |
| AWS Amplify Gen 3 Hosting | Basic Plan (Free Tier) | `$0.00 / mo` |
| Amplify Gen 3 Managed PostgreSQL 17 + Auth | Starter Free Allowance | `$0.00 / mo` |
| Static Assets & Client FinOps Engine | Client-side Vite Bundle | `$0.00 / mo` |
| **Total** | | **`$0.00 / mo`** |

## License

MIT — see [LICENSE](LICENSE).
