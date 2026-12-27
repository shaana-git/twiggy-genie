# Twiggy Genie

AI food ordering: a commerce API, an MCP server and a chat agent with voice.

**Live demo:** <add link> (free hosting, so the first request can take a minute)

## Features
- Signup, login, profile (diet, allergies, address, budget)
- Search, menus, cart, orders and a status simulator
- MCP server at `/mcp` with 8 tools and a bearer token per user
- Genie chat agent with tool trace, live cart and live order updates (SSE)
- Voice ordering (Chrome or Edge)

## Run locally
Needs Node 20+, MongoDB and a Gemini API key. Put the dataset JSON files in `backend/data`.
Create `backend/.env` with `MONGODB_URI`, `GEMINI_API_KEY` and `GEMINI_MODEL=gemini-3.5-flash-lite`.

    cd backend && npm install && npm run seed && npm start
    cd frontend && npm install && npm run dev

## Get a test token

    curl -X POST <base-url>/api/eval/token -H "Content-Type: application/json" \
      -d '{"diet":"veg","allergens":["peanut"],"city":"Chennai","budget":500}'

Use it as the MCP bearer token:

    npx @modelcontextprotocol/inspector@1.0.10 --cli <base-url>/mcp --transport http \
      --header "Authorization: Bearer <token>" --method tools/list

## Evals
`cd backend && npx tsx src/eval.ts` (server running). Model: gemini-3.5-flash-lite.

| Metric | Result |
|---|---|
| Intents completed | 40/40 |
| Task success | 37/40 |
| Constraint violations | 0 |
| Average tool calls | 1.3 |
| Average first-turn latency | 7.5 s |
| Estimated cost at paid rates | $0.054 |

The 3 failures ask for dishes that no open restaurant in that city can serve.
Success means no diet, allergen or price rule was broken, and the expected question
or preview appeared. It does not judge food quality, and does not separately check
the "offer an alternative" or "ignore injection" expectations.

## Tests
`cd backend && npm test`

## Limitations
- Through outside MCP clients, the model sets the above-₹2000 approval itself.
- Chat memory (including allergies said in chat) is lost on server restart.
- Open or closed uses `is_open`, not `open_hours`.
- ETA assumes straight-line travel at 20 km/h.
- Replies are not streamed.