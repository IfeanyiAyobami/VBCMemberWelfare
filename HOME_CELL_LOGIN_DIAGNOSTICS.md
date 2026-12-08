# Home Cell login diagnostics patch for v4.16

Apply the files inside vbc-member-care over your current project, then commit/push and let Netlify finish deploying. No new SQL, settings, password changes or dependencies.

Attempt one sign-in after deployment. In the same Netlify function log, find event hco_login_failure and send that JSON line. Stages identify admin_client, pin_lookup, pin_verification, auth_user_lookup, session_link, session_client, session_verification or session_preference. provider_code contains a safe provider error code if available.

This is a diagnostic patch, not a claim that the underlying 503 has been fixed. Existing public messages and HTTP responses are unchanged. No request bodies, identifiers, PINs, hashes, keys, tokens or raw provider messages are logged. Existing hco_request logs remain.

Validation: Home Cell PIN database/routes/persistence/generation suite, TypeScript and Next.js production build passed using fixture configuration. Route tests verify failure stage/code and that known private values do not appear in diagnostic logs. Live Netlify/Supabase not exercised.
