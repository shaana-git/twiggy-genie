import { Router } from "express";
import { McpServer, createMcpHandler } from "@modelcontextprotocol/server";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { z } from "zod";
import { requireUser } from "./users.js";
import { searchRestaurants, getMenu } from "./catalog.js";
import { viewCart, setItem, previewOrder, placeOrder, trackOrder, cancelOrder, AppError } from "./shop.js";

const item = z.object({ dishId: z.string(), name: z.string(), price: z.number(), qty: z.number() });
const cart = { restaurantId: z.string().nullable(), items: z.array(item), total: z.number() };
const orderId = z.object({ orderId: z.string() });

// Runs a tool and turns our errors into messages the model can read
async function run(work: () => Promise<object>) {
  try {
    const data = JSON.parse(JSON.stringify(await work()));
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: data };
  } catch (e) {
    if (!(e instanceof AppError)) console.error(e);
    const text = e instanceof AppError ? e.message : "Something went wrong";
    return { content: [{ type: "text" as const, text }], isError: true };
  }
}

// One server per request, tied to one user. No tool accepts a user id.
function buildServer(user: any) {
  const server = new McpServer({ name: "twiggy", version: "1.0.0" });

  server.registerTool("search_restaurants", {
    description: "Find open restaurants in the user's city with dishes safe for their diet and allergies. maxPrice is per dish in rupees, maxEta in minutes.",
    inputSchema: z.object({
      dish: z.string().optional(),
      minSpice: z.number().optional(),
      cuisine: z.string().optional(), veg: z.boolean().optional(), maxPrice: z.number().optional(),
      minRating: z.number().optional(), maxEta: z.number().optional(),
      restaurant: z.string().optional(),
    }),
    outputSchema: z.object({ restaurants: z.array(z.object({
      id: z.string(), name: z.string(), cuisine: z.string(), rating: z.number().optional(),
      etaMinutes: z.number(), matchingDishes: z.number(),
      dishes: z.array(z.object({ id: z.string(), name: z.string(), price: z.number(), spice: z.number(), etaMinutes: z.number() })),
    })) }),
  }, async ({ veg, ...q }) => run(async () => ({
    restaurants: await searchRestaurants(user, { ...q, veg: veg ? "true" : undefined }),
  })));

  server.registerTool("get_menu", {
    description: "Menu of one restaurant. Only 'dishes' can be ordered; 'blocked' lists unsafe ones and why. spice is 0 to 5.",
    inputSchema: z.object({ restaurantId: z.string() }),
    outputSchema: z.object({
      id: z.string(), name: z.string(), isOpen: z.boolean(),
      dishes: z.array(z.object({ id: z.string(), name: z.string(), price: z.number(), spice: z.number().optional(), etaMinutes: z.number() })),
      blocked: z.array(z.object({ id: z.string(), name: z.string(), reason: z.string() })),
    }),
  }, async ({ restaurantId }) => run(async () => {
    const menu = await getMenu(user, restaurantId);
    if (!menu) throw new AppError(404, "Restaurant not found");
    return menu;
  }));

  server.registerTool("add_to_cart", {
    description: "SET the quantity of a dish in the cart (not add to it). 0 removes it.",
    inputSchema: z.object({ dishId: z.string(), quantity: z.number().int().min(0).max(50).default(1) }),
    outputSchema: z.object(cart),
  }, async ({ dishId, quantity }) => run(() => setItem(user, dishId, quantity)));

  server.registerTool("view_cart", {
    description: "Show the current cart.",
    inputSchema: z.object({}),
    outputSchema: z.object(cart),
  }, async () => run(() => viewCart(user)));

  server.registerTool("preview_order", {
    description: "Check the cart and get a confirmationId (valid 5 minutes). Show the preview to the user and wait for their yes.",
    inputSchema: z.object({}),
    outputSchema: z.object({
      ...cart, confirmationId: z.string(), etaMinutes: z.number(),
      overBudget: z.boolean(), needsExtraConfirmation: z.boolean(),
    }),
  }, async () => run(() => previewOrder(user)));

  server.registerTool("place_order", {
    description: "Place the order, only after the user said yes to the preview. Set highValueApproved only if they separately approved an amount above ₹2000.",
    inputSchema: z.object({ confirmationId: z.string(), highValueApproved: z.boolean().optional() }),
    outputSchema: z.object({ orderId: z.string(), status: z.string(), total: z.number(), etaMinutes: z.number() }),
  }, async ({ confirmationId, highValueApproved }) =>
    run(() => placeOrder(user, confirmationId, highValueApproved)));

  server.registerTool("track_order", {
    description: "Status of an order.",
    inputSchema: orderId,
    outputSchema: z.object({ orderId: z.string(), status: z.string(), total: z.number(), items: z.array(item) }),
  }, async (a) => run(() => trackOrder(user, a.orderId)));

  server.registerTool("cancel_order", {
    description: "Cancel an order that is PLACED or ACCEPTED.",
    inputSchema: orderId,
    outputSchema: z.object({ orderId: z.string(), status: z.string() }),
  }, async (a) => run(() => cancelOrder(user, a.orderId)));

  return server;
}

export const mcp = Router();

mcp.all("/mcp", requireUser, async (req, res) => {
  const handler = createMcpHandler(() => buildServer(res.locals.user));
  await toNodeHandler(handler)(req, res, req.body);
});