import { readFile } from "node:fs/promises";
import mongoose from "mongoose";
import { connectDb } from "./db.js";
import { Restaurant, Dish } from "./models.js";

async function load(file: string): Promise<any[]> {
  const path = new URL(`../data/${file}`, import.meta.url);
  const data = JSON.parse(await readFile(path, "utf8"));
  if (!Array.isArray(data)) throw new Error(`${file} is not a JSON array`);
  return data;
}

// MongoDB calls the id "_id"
const withId = ({ id, ...rest }: any) => ({ _id: id, ...rest });

const restaurants = (await load("restaurants.json")).map(withId);
const dishes = (await load("dishes.json")).map((d) => ({
  ...withId(d),
  // lowercase, so "Peanut" can't slip past a "peanut" check
  allergens: (d.allergens ?? []).map((a: string) => a.trim().toLowerCase()),
}));

await connectDb();

// clear first, so running this twice is safe
await Restaurant.deleteMany({});
await Dish.deleteMany({});
await Restaurant.insertMany(restaurants);
await Dish.insertMany(dishes);

console.log("Restaurants:", await Restaurant.countDocuments());
console.log("Dishes:", await Dish.countDocuments());
console.log("Allergens:", await Dish.distinct("allergens"));
console.log("Sample:", await Restaurant.findById("R001").lean());

await mongoose.disconnect();