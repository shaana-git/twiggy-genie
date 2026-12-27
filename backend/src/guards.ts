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