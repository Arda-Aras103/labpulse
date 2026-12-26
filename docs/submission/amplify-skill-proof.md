# AWS Agent Toolkit — Amplify Skill Installation & Usage Proof

## 1. Exact Installation Command & Output

Executed on Fedora Linux (`aws-cli/2.42.5`, Node `v22.23.4`):

```bash
$ aws agent-toolkit add-skill --skill-name aws-amplify --agent opencode --region us-east-1
  Installed aws-amplify (v3) to OpenCode — ~/.agents/skills/.

$ aws agent-toolkit list-installed-skills --region us-east-1
{
    "skills": [
        {
            "agent": "Universal (Codex, Devin, Gemini CLI, OpenCode, Windsurf)",
            "name": "aws-amplify",
            "path": "/home/ardaaras/.agents/skills/aws-amplify/SKILL.md"
        }
    ]
}
```

## 2. How the `aws-amplify` (v3) Skill Shaped LabPulse

Reading the installed `aws-amplify` v3 skill and its bundled reference docs directly drove five architectural decisions:

1. **Amplify Gen 3 (`amplify.jsonc`) over legacy Gen 2:** The skill surfaced that Gen 3 (`amplify.jsonc`, `aws amplifygen3`, Basic Free Plan) is AWS's current default for web apps with managed PostgreSQL 17 and built-in Auth.
2. **SPA Routing via `spa_fallback`:** Following `references/core-routes.md`, `amplify.jsonc` configures `"spa_fallback": "/index.html"` instead of a `"/*"` rewrite that would break JS/CSS asset requests.
3. **Vite Build-Time Variable Inlining:** Following `references/backend-page-with-login.md`, `vite.config.ts` inlines only `AMPLIFY_BACKEND_URL` and `AMPLIFY_BACKEND_PUBLISHABLE_KEY` via `define` and omits `server.port` so `aws amplifygen3 local run` can allocate ports cleanly.
4. **PostgreSQL 17 Migration & Strict RLS Rules:** Following `references/backend-migrations-create.md` and `references/backend-auth-grants-rls.md`, `migrations/20261226111500_create_labpulse_tables.sql` uses a 14-digit UTC timestamp, `bigint generated always as identity` keys, `owner_id text not null default auth.uid() references auth."user"(id) on delete cascade`, `(select auth.uid()) = owner_id` policies on all 4 CRUD operations, and explicit `grant ... to authenticated` with zero `anon` privileges.
5. **Client SDK Integration:** Uses `@aws-amplifygen3/backend-client-js` (`createClient(url, key)`) with a graceful local demo fallback when backend env vars are not injected yet.

## 3. Clean Uninstall Command (Optional Post-Hackathon Cleanup)

```bash
aws agent-toolkit remove-skill --skill-name aws-amplify --agent opencode --region us-east-1
```
