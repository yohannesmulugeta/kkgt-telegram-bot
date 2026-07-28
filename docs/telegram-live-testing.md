# Telegram Live Testing

`npm run dev:telegram` starts temporary Cloudflare Quick Tunnels for the local API and web app.

```powershell
npm run dev:telegram
```

The command:

1. Resolves `cloudflared` from PATH or common Windows install locations.
2. Starts an API tunnel to the configured local API port.
3. Starts Vite with `VITE_API_BASE_URL` set to the generated API tunnel URL.
4. Starts a web tunnel to Vite.
5. Starts the bot/API with the generated Mini App URL and CORS origin.
6. Runs bot setup against the generated web URL.
7. Prints local/public URLs without printing the bot token.

The Vite dev server allows `.trycloudflare.com` hosts only. It does not use `allowedHosts: true`.

## Remaining BotFather Actions

BotFather is still needed for:

- Creating the bot initially
- Regenerating a token
- Changing bot picture
- Any Telegram domain setting that Telegram does not expose through the Bot API

## Testing Flow

1. Run `npm run dev:telegram`.
2. Open the bot in Telegram.
3. Open the Mini App.
4. Browse `/products`.
5. Open a product detail.
6. Submit an order request or enquiry with a verified Telegram session.

No bot token is placed in any tunnel URL.
