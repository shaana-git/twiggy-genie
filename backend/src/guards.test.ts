import { test } from "node:test";
import assert from "node:assert/strict";
import { blockReason, travelMinutes } from "./rules.js";
import { priceLimit, chatAllergens } from "./guards.js";

const dish = (over = {}) => ({ veg_type: "veg", jain_friendly: true, allergens: [] as string[], ...over });
const user = (diet: string, allergens: string[] = []) => ({ diet, allergens });

test("blocks the user's allergen", () => {
  assert.equal(blockReason(dish({ allergens: ["peanut"] }), user("nonveg", ["peanut"])), "contains peanut");
});

test("enforces each diet", () => {
  assert.ok(blockReason(dish({ veg_type: "egg" }), user("veg")));
  assert.ok(blockReason(dish({ jain_friendly: false }), user("jain")));
  assert.ok(blockReason(dish({ veg_type: "nonveg" }), user("eggetarian")));
  assert.equal(blockReason(dish({ veg_type: "egg" }), user("eggetarian")), null);
});

test("reads a price limit but not a time", () => {
  assert.equal(priceLimit("something spicy under ₹300"), 300);
  assert.equal(priceLimit("arrives within 30 minutes"), undefined);
    assert.equal(priceLimit("is there anything for 150"), 150);
});

test("picks up allergies said in chat", () => {
  assert.deepEqual(chatAllergens("no peanuts, I am vegetarian"), ["peanut"]);
  assert.deepEqual(chatAllergens("without dairy and eggs"), ["dairy", "egg"]);
  assert.deepEqual(chatAllergens("egg fried rice please"), []);
});

test("travel time is zero at the same spot", () => {
  assert.equal(travelMinutes({ lat: 13.08, lng: 80.27 }, { city: "Chennai" }), 0);
});