# Manual Game Library setup

The manual catalogue stores searchable metadata in `educational_games`. HTML packages and their replacement history live in separate tables with no client-role grants. Only an authenticated profile whose `profiles.role` is `admin` can use the management API. Students and teachers can read published metadata; the play route returns the selected package inside a sandboxed iframe.

## Supabase setup

Apply any missing migrations in order: `supabase/migrations/0015_instruction_profile_access.sql`, `supabase/migrations/0016_manual_game_library.sql`, then `supabase/migrations/0017_profiles_read_own.sql`. These files are additive and do not drop existing tables or change the `instruction_profiles.resource_type` check.

Bootstrap an administrator with a trusted SQL Editor session, replacing the email with the administrator's existing Supabase Auth email:

```sql
insert into public.profiles (id, role)
select id, 'admin' from auth.users where lower(email) = lower('ADMIN_EMAIL_HERE')
on conflict (id) do update set role = 'admin';
```

## Server configuration

Set `SUPABASE_SERVICE_ROLE_KEY` as a server-only environment variable in local development and the hosting provider. It is used only by server routes for private source/history table reads and writes. Never prefix it with `NEXT_PUBLIC_`. The current `.env.local` does not contain this key, so game source operations will return a configuration error until it is set.

## Supported package format and isolation

Upload or paste one complete HTML document up to 2 MiB. Inline CSS/JavaScript, bundled libraries such as Three.js, and data URI assets are supported. React project source, ZIP bundles, remote CDN scripts/assets, network APIs, nested frames, and server-side code are not supported. The player uses `sandbox="allow-scripts allow-pointer-lock"` without same-origin access, and response CSP blocks network connections and remote resources. The game cannot access the EDUSPHERE DOM or browser storage through that frame.

Because a browser must receive code to run a game, this design isolates execution but cannot make client-delivered code confidential to a determined player inspecting browser traffic or developer tools. Do not paste secrets, API keys, personal data, or code whose confidentiality is a requirement. A separate game-serving origin would be required for stronger origin separation; it is not configured in this repository.
