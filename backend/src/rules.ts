type Dish = { veg_type: string; jain_friendly: boolean; allergens: string[] };
type Profile = { diet: string; allergens: string[] };

// Returns why a dish is not allowed, or null if it is safe
export function blockReason(dish: Dish, user: Profile): string | null {
  const allergen = dish.allergens.find((a) => user.allergens.includes(a));
  if (allergen) return `contains ${allergen}`;
  if (user.diet === "veg" && dish.veg_type !== "veg") return "not vegetarian";
  if (user.diet === "jain" && (dish.veg_type !== "veg" || !dish.jain_friendly)) return "not Jain-friendly";
  if (user.diet === "eggetarian" && dish.veg_type === "nonveg") return "non-veg";
  return null;
}

const CENTRES: Record<string, [number, number]> = {
  Bengaluru: [12.97, 77.59], Mumbai: [19.08, 72.88], Delhi: [28.61, 77.21],
  Hyderabad: [17.39, 78.49], Chennai: [13.08, 80.27], Pune: [18.52, 73.86],
};

// Straight-line distance at 20 km/h. Test users have no address, so use the city centre.
export function travelMinutes(r: { lat: number; lng: number }, user: any): number {
  const [cLat, cLng] = CENTRES[user.city];
  const lat = user.address?.lat ?? cLat;
  const lng = user.address?.lng ?? cLng;
  const rad = Math.PI / 180;
  const a =
    Math.sin(((r.lat - lat) * rad) / 2) ** 2 +
    Math.cos(lat * rad) * Math.cos(r.lat * rad) * Math.sin(((r.lng - lng) * rad) / 2) ** 2;
  const km = 12742 * Math.asin(Math.sqrt(a));
  return Math.round((km / 20) * 60);
}