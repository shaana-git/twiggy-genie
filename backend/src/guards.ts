// "under 300" -> 300, but "within 30 mins" is a time, not money
export function priceLimit(message: string) {
  const found = message.match(
    /(?:(?:under|below|within|less than|up ?to)\s*(?:₹|rs\.?\s*)?(\d+)|\bfor\s*(?:₹|rs\.?\s*)?(\d{3,}))(?!\d|\s*min)/i);
  return found ? Number(found[1] ?? found[2]) : undefined;
}

const WORDS: [string, string[]][] = [
  ["peanuts?", ["peanut"]], ["tree[ _-]?nuts?", ["tree_nut"]], ["nuts?", ["peanut", "tree_nut"]],
  ["dairy|milk|lactose", ["dairy"]], ["eggs?", ["egg"]], ["gluten|wheat", ["gluten"]],
  ["soya?", ["soy"]], ["shellfish|prawns?|shrimps?", ["shellfish"]],
];
const ANY = WORDS.map(([w]) => w).join("|");
const AFTER = new RegExp(
  `\\b(?:allergic to|allergy to|without|avoid|no)\\s+(?:(?:any\\s+)?(?:${ANY})\\b(?:\\s*(?:,|and|or|&)\\s*)?)+`, "gi");
const BEFORE = new RegExp(`\\b(?:${ANY})[ -](?:free|allergy)\\b`, "gi");

// Allergens the user mentions in chat, on top of their profile
export function chatAllergens(message: string): string[] {
  const text = [...(message.match(AFTER) ?? []), ...(message.match(BEFORE) ?? [])].join(" ");
  return [...new Set(WORDS.flatMap(([w, names]) => (new RegExp(`\\b(?:${w})\\b`, "i").test(text) ? names : [])))];
}

type Past = { restaurantId?: string | null; items: { dishId: string; qty: number }[] };

// The most repeated order; on a tie, the newest (pass orders newest first)
export function pickUsual<T extends Past>(orders: T[]): T | undefined {
  const key = (o: T) => `${o.restaurantId}|${o.items.map((i) => `${i.dishId}x${i.qty}`).sort().join(",")}`;
  const counts = new Map<string, number>();
  for (const o of orders) counts.set(key(o), (counts.get(key(o)) ?? 0) + 1);
  return [...orders].sort((a, b) => counts.get(key(b))! - counts.get(key(a))!)[0];
}

// Which meal it is in India, and dish words that suit it
export function mealFor(date = new Date()) {
  const hour = Number(new Intl.DateTimeFormat("en-GB",
    { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(date));
  if (hour >= 5 && hour < 11) return { name: "breakfast", words: /idli|dosa|upma|vada|paratha|poha/i };
  if (hour >= 11 && hour < 16) return { name: "lunch", words: /biryani|khichdi|rice|thali|salad/i };
  if (hour >= 16 && hour < 19) return { name: "snacks", words: /chaat|vada|manchurian|sandwich|momo|samosa/i };
  return { name: "dinner", words: /biryani|paneer|noodles|curry|chicken|roti|naan|rice/i };
}