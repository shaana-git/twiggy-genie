# Architecture

    Browser (React) -> /api/chat -> Genie agent -> MCP (/mcp) -> services -> MongoDB
    Outside MCP clients ------------------------^                  ^
    REST API ------------------------------------------------------+

## Safety rules live in code
- Diet and allergens are checked on search, menu, add to cart and preview.
- `place_order` needs a confirmation id: tied to the user and cart, valid 5 minutes, single use.
- Genie has no `place_order` tool. The app places the order only after an explicit "yes",
  and asks twice above ₹2000.
- Restaurant descriptions are never sent to the model, to block prompt injection.

## Ask or act
The model asks one question when a request is vague or refers to nothing
(like "make it two" with an empty cart). Otherwise it searches and adds to the cart.

## A failure and the fix
Genie offered desserts that could not be ordered, because it saw dish names from
every city. It now sees only dishes this user can order from open restaurants.
Average tool calls fell from 2.4 to 1.3 in the evals.