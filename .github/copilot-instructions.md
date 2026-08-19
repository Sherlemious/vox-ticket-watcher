Follow AGENTS.md when deploying.

Never commit DISCORD_WEBHOOK_URL, .dev.vars, or .env files. Put the webhook in the environment and run `npm run deploy`.

If deploy prints JSON with ask_user, surface those questions to the user instead of guessing.
