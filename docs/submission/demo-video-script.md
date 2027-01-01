# LabPulse — <3 Minute Demo Video Script (Target: 2m 25s)

## Pre-Recording Checklist
- Open the live deployed Amplify URL (or local preview during rehearsal) at 1440x900 dark mode.
- Have one terminal window ready showing `aws agent-toolkit list-installed-skills --region us-east-1` and `npm test` (14/14 passing).
- Keep narration crisp, natural, and direct. Total length strictly under 3 minutes.

---

## Shot-by-Shot Flow

### 0:00 – 0:25 | Hook & Problem
- **Screen:** LabPulse Active Radar dashboard showing KPI cards (`Active Labs: 3`, `Overdue / Leak Risk: 1`, `Active Monthly Burn: $101.90`, `Prevented Waste: $133.74`).
- **Narration:**
  "Hi, I'm Arda, a Computer Engineering student and AWS Student Builder Group Leader. Every time student builders or small teams spin up temporary AWS workshops, someone stops an EC2 instance and assumes billing stopped—while a NAT Gateway at $32.85/month or an idle Elastic IP quietly runs all month. I built LabPulse on AWS Amplify Gen 3 to stop cloud lab bill shock before and after deployment."

### 0:25 – 0:55 | Pre-Flight Cost & Free-Tier Trap Simulator
- **Screen:** Click **Pre-Flight Cost Estimator** tab. Toggle **12-Month AWS Free Tier** on/off. Add `2x NAT Gateway` and `1x EKS Control Plane`. Point to the live red Guardrail Findings panel showing exact monthly impact and safer alternatives (e.g., S3 Gateway Endpoint $0 or LocalStack).
- **Narration:**
  "Before anyone runs Terraform or clicks Launch, they test their stack in the Pre-Flight Estimator. Even with AWS Free Tier enabled, LabPulse immediately catches non-Free-Tier traps like NAT Gateways, Elastic IPs, and EKS control planes, and suggests zero-cost alternatives. One click turns this stack into a tracked lab session with a strict TTL."

### 0:55 – 1:35 | Active TTL Radar, Prod Guardrail & Teardown Runbook
- **Screen:** Click **Active Radar**.
  1. Click **Runbook** on `Multi-AZ WordPress ECS Demo` → show copy-paste read-only dry-run audit, AWS CLI cleanup, Terraform destroy plan, and post-teardown zero-leak verification commands. Close modal.
  2. Click **Mark Clean** on the protected `Student Builder Group Portal (env=prod)` → show the toast blocking teardown and logging a `protected_block` event!
  3. Click **Mark Clean** on the overdue `Orphaned EIP + EBS Snapshot Test` → show Active Monthly Burn drop and Prevented Waste jump immediately.
- **Narration:**
  "On the Active Radar, every lab has a live TTL clock and a region-scoped teardown runbook—always starting with read-only dry-run inspection and ending with a zero-leak check. Production environments tagged `env=prod` are double-gated so you can't accidentally generate destructive commands or mark them torn down. When a dev lab is cleaned up, LabPulse logs the prevented monthly burn."

### 1:35 – 2:05 | Workshop Blueprints & Audit Export
- **Screen:** Click **Workshop Blueprints** (show the 4 pre-audited templates including Amplify Gen 3 Free-Tier Full-Stack Lab), then click **Audit & Savings** (show event timeline + Export CSV button).
- **Narration:**
  "Club leads and instructors can launch workshops from pre-audited blueprints with built-in checklists, and export a CSV audit report after every sprint."

### 2:05 – 2:25 | Under the Hood: AWS Agent Toolkit & Amplify Gen 3
- **Screen:** Quick split view of terminal (`aws agent-toolkit list-installed-skills` showing `aws-amplify` v3 + `npm test` 14/14 passing) and `migrations/20261226194500_harden_rls_and_guardrails.sql` showing PostgreSQL 17 RLS policies and DB-level `env=prod` guardrails.
- **Narration:**
  "Under the hood, I installed the AWS Agent Toolkit `aws-amplify` v3 skill, which guided me to build on AWS Amplify Gen 3—hosting a React TypeScript frontend alongside managed PostgreSQL 17 with strict per-user Row Level Security on the Free Basic Plan, costing $0 a month. Thanks for watching!"
