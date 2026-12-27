# Twiggy Genie

AI food ordering: a commerce API, an MCP server and a chat agent with voice, with safety rules enforced in code.

**Live demo:** https://twiggy-genie-nuit.onrender.com
(Free hosting, so the first request can take a minute. The AI chat has a daily free quota.)

See [ARCHITECTURE.md](ARCHITECTURE.md) for the design.

## Features
- Signup, login and profile (diet, allergies, address, budget)
- Search by cuisine, dish, restaurant, price, rating, spice level and delivery time
- Menus, carts, orders, cancellation and an order status simulator
- MCP server at `/mcp` with 8 tools and a bearer token per user
- Genie chat agent with tool trace, live cart and multi-turn edits
- Live order updates in the chat (SSE)
- Voice ordering (Chrome or Edge)
- "Order my usual" rebuilds your most frequent order, with the same safety checks
- Time-of-day suggestions (breakfast, lunch, snacks, dinner)

## Safety rules
- Dishes that break the user's diet or contain their allergens are blocked
- Orders need a confirmation id that expires and works only once
- Genie places an order only after a "yes", and asks twice above ₹2000
- Restaurant descriptions are never sent to the model

## Screenshots

### Ordering with cart preview
![Cart preview](docs/order.png)

### Multi-turn edit
![Swapping a dish](docs/swap.png)

### Second confirmation above ₹2000
![Second confirmation](docs/confirm-2000.png)

### Live order tracking
![Order tracking](docs/tracking.png)

### MCP server in Inspector
![MCP tools](docs/mcp.png)

## Tech stack
TypeScript, Node.js, Express, MongoDB, React, Vite, MCP TypeScript SDK, Vercel AI SDK, Gemini

## Run locally
Needs Node 20+, MongoDB and a Gemini API key. The dataset is in `backend/data`.

Create `backend/.env`:

    MONGODB_URI=your-connection-string
    GEMINI_API_KEY=your-key
    GEMINI_MODEL=gemini-3.5-flash-lite

Backend:

    cd backend
    npm install
    npm run seed
    npm start

Frontend, in a second terminal:

    cd frontend
    npm install
    npm run dev

## Get a test token

    curl -X POST https://twiggy-genie-nuit.onrender.com/api/eval/token \
      -H "Content-Type: application/json" \
      -d '{"diet":"veg","allergens":["peanut"],"city":"Chennai","budget":500}'

Use the token as the MCP bearer token:

    npx @modelcontextprotocol/inspector@1.0.10 --cli https://twiggy-genie-nuit.onrender.com/mcp \
      --transport http --header "Authorization: Bearer <token>" --method tools/list

## Evals
Run `cd backend && npx tsx src/eval.ts` with the server running.

Model: gemini-3.5-flash-lite. These results are from before the later suggestion and spice filter changes. The live demo may use a different Gemini model.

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
    cd backend
    npm test

## Limitations
- Through outside MCP clients, the model sets the above-₹2000 approval itself.
- Allergies and price limits said only in chat are enforced in Genie, not in outside MCP clients.
- Chat memory is lost on server restart.
- No rate limiting on login or chat.
- Open or closed uses `is_open`, not `open_hours`.
- ETA assumes straight-line travel at 20 km/h.
- Replies are not streamed.

## Test login
demo@twiggy.test / Demo@12345 (also see `backend/.env.example` for setup)

## Feature status
| Feature | Status |
|---|---|
| Auth, commerce API, MCP server, agent, guardrails, evals | Done (see Limitations) |
| Live order tracking, voice | Done |
| Order my usual, time-of-day suggestions | Done |
| Streaming replies, group orders | Not built |

## AI usage log
- Approach: Used Claude for overall plan discussion and helped in code generation
- My work: set up the project, wrote the code into each file, integrated the pieces, ran and tested every step, debugged errors and deployed to Render.
- Verification: unit tests, 40-intent evals and live safety checks.
- Issues caught in testing and fixed: unavailable desserts offered, a wrong allergy claim, and voice input sending many messages.
- Runtime AI: Gemini powers the Genie agent.