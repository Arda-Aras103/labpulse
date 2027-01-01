# LabPulse — Hackathon Pre-Submission & SBGL Checklist

Target deadline: **2027-01-15** (`AWS Amplify — Amplify Your Ideas Hackathon`, Category: **Workplace Efficiency**).

## 1. Local & Cloud Deploy Steps

> Note: Fedora's distro `awscli2` package may not bundle the `amplifygen3` subcommand. If `aws amplifygen3 --help` fails, install the official upstream AWS CLI v2 zip bundle into `~/.local/aws-cli` (or run from a clean Linux/CloudShell session) before deploying.

```bash
# 1. Verify tests and production bundle locally
cd projects/cloud/labpulse
npm test && npx tsc --noEmit && npm run build

# 2. Deploy preview + migrations via Amplify Gen 3
aws amplifygen3 deploy --env preview

# 3. Run two-user RLS + guardrail verification against preview (NEVER prod)
AMPLIFY_BACKEND_URL="<PREVIEW_BACKEND_URL>" \
AMPLIFY_BACKEND_PUBLISHABLE_KEY="<PREVIEW_PUBLISHABLE_KEY>" \
CHECK_LOGIN_PASSWORD="$(openssl rand -base64 18)" \
node scripts/check-rls.mjs

# 4. Delete the temporary RLS test users printed by check-rls.mjs
aws amplifygen3 backend user delete --env preview --email <TEST_USER_A> --yes
aws amplifygen3 backend user delete --env preview --email <TEST_USER_B> --yes

# 5. Deploy production URL for submission
aws amplifygen3 deploy --env production
```

## 2. Demo Video (<3 Minutes)

- Follow `docs/submission/demo-video-script.md` (target `2m 25s`, strictly under `3m 00s`).
- Record at `1440x900` dark mode on the live Amplify Gen 3 URL.
- Show: (1) Active Radar KPIs, (2) Pre-Flight Estimator catching NAT Gateway + EKS traps, (3) Teardown Runbook + `env=prod` block toast, (4) Workshop Blueprints + CSV export, (5) Terminal showing `aws agent-toolkit list-installed-skills` (`aws-amplify` v3) + `npm test` (14/14 passing).

## 3. AWS Builder Center Article #2 Publish Checks

- Source draft: `notes/20-engineering/aws/article-2-amplify-labpulse.md` (~1,430 words, pure standard Markdown — copy everything below the YAML `---` frontmatter).
- Replace the two placeholders before clicking Publish:
  - `[ADD_LIVE_AMPLIFY_URL_AFTER_DEPLOY]`
  - `[ADD_DEMO_VIDEO_URL_BEFORE_PUBLISH]`
- Confirm category tag (**Workplace Efficiency**) and hackathon tag/form fields match the official hackathon page.
- Confirm zero NDA/internal leaks (no Pulse URLs, no official AWS emails, no Asset Generator credentials, no referral link in public article).

## 4. Post-Publish SBGL Actions (Within 14 Days)

- [ ] Submit the official Hackathon entry form with live URL, GitHub repo, video URL, and published Builder Center article URL.
- [ ] Submit the SBGL Article Completion Pulse form (`UFCU5WJ9`) within 14 days of publication.
- [ ] Share the published Builder Center article link in `#sbgl-rachel-c8` (article #2 of 4).
- [ ] Verify AWS Billing Console stays at `$0.00` (Basic Free Plan) after deploy.
