# UHL Discord bot

Independent Node.js service in the shared UHL repository. Website authentication remains unchanged.

## Local setup

Use Node.js 22 or newer. Copy .env.example to .env, populate secrets locally, run npm install, npm run check, npm run build, then npm start. Do not commit .env or any credentials. The initial service only checks Discord and Supabase connectivity; it does not send messages or modify roles. Dry run is the default.

## DigitalOcean

Deploy independently from the existing EA service under a dedicated unprivileged OS user. Use a separate working directory and systemd service. Keep secrets in a protected environment file outside the public repository. Confirm server capacity and existing services before setup. No inbound public port is required for this gateway-based bot.

## Integration roadmap

- Coordinate an additive migration with Claude for a durable outbox, role/channel settings, schedules, delivery audit log, and worker heartbeat.
- Derive role state from authoritative league records; modify only configured roles. Exclude test and unpublished seasons from external effects.
- Queue player DMs and public confirmed transactions separately. Keep private bid details out of public messages. Deduplicate jobs and retry transient failures.
- Store schedule time zones and recurrence rules; claim jobs atomically and log each occurrence.
- Add a staff-only management panel in src/live with server-enforced authorization. Keep secrets out of the browser.
- Add tests for permission boundaries, duplicate events, blocked DMs and test season isolation before enabling delivery.

The bot uses the existing Discord application, not a replacement OAuth application. Current scaffold is not yet tested or deployed.
