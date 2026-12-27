import { Router } from "express";
import { z } from "zod";
import { Restaurant, Dish } from "./models.js";
import { blockReason, travelMinutes } from "./rules.js";
import { requireUser } from "./users.js";

export const searchInput = z.object({
  cuisine: z.string().optional(),
  restaurant: z.string().optional(),
  veg: z.enum(["true", "false"]).optional(),
  minSpice: z.coerce.number().optional(),
  maxPrice: z.coerce.number().optional(),
  minRating: z.coerce.number().optional(),
  maxEta: z.coerce.number().optional(),
  dish: z.string().optional(),
});

export async function searchRestaurants(user: any, q: z.infer<typeof searchInput>) {
  let list = await Restaurant.find({ city: user.city, is_open: true }).lean();
  if (q.cuisine) list = list.filter((r) => r.cuisine.toLowerCase() === q.cuisine!.toLowerCase());
    if (q.restaurant)
    list = list.filter((r) => ` ${r.name.toLowerCase()} `.includes(` ${q.restaurant!.toLowerCase()} `));
  if (q.minRating) list = list.filter((r) => (r.rating ?? 0) >= q.minRating!);

  const dishes = await Dish.find({ restaurant_id: { $in: list.map((r) => r._id) } }).lean();

  return list
    .flatMap((r) => {
      const matches = dishes.filter(
        (d) =>
          d.restaurant_id === r._id &&
          !blockReason(d, user) &&
          (!q.minSpice || (d.spice_level ?? 0) >= q.minSpice) &&
          (!q.dish || q.dish.toLowerCase().split(/\s+/).every((w) => d.name.toLowerCase().includes(w))) &&
          (q.veg !== "true" || d.veg_type === "veg") &&
          (!q.maxPrice || d.price <= q.maxPrice) &&
          (!q.maxEta || d.prep_minutes + travelMinutes(r, user) <= q.maxEta),
      );
      if (!matches.length) return [];
      const fastest = Math.min(...matches.map((d) => d.prep_minutes));
      return [{
        id: r._id, name: r.name, cuisine: r.cuisine, rating: r.rating,
        etaMinutes: fastest + travelMinutes(r, user), matchingDishes: matches.length,
                dishes: matches.slice(0, q.restaurant ? 10 : 3).map((d) => ({
          id: d._id, name: d.name, price: d.price, spice: d.spice_level ?? 0,
          etaMinutes: d.prep_minutes + travelMinutes(r, user),
        })),
      }]; // description is left out on purpose: it is untrusted text
    })
    .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
    .slice(0, 10);
}

export async function getMenu(user: any, restaurantId: string) {
  const r = await Restaurant.findById(restaurantId).lean();
  if (!r) return null;
  const dishes = await Dish.find({ restaurant_id: r._id }).lean();
  return {
    id: r._id, name: r.name, isOpen: r.is_open,
    dishes: dishes.filter((d) => !blockReason(d, user)).map((d) => ({
      id: d._id, name: d.name, price: d.price, spice: d.spice_level,
      etaMinutes: d.prep_minutes + travelMinutes(r, user),
    })),
    blocked: dishes.flatMap((d) => {
      const reason = blockReason(d, user);
      return reason ? [{ id: d._id, name: d.name, reason }] : [];
    }),
  };
}

export const catalog = Router();

catalog.get("/restaurants", requireUser, async (req, res) => {
  const q = searchInput.safeParse(req.query);
  if (!q.success) return res.status(400).json({ error: q.error.issues });
  res.json(await searchRestaurants(res.locals.user, q.data));
});

catalog.get("/restaurants/:id/menu", requireUser, async (req, res) => {
  const menu = await getMenu(res.locals.user, String(req.params.id));
  if (!menu) return res.status(404).json({ error: "Restaurant not found" });
  res.json(menu);
});