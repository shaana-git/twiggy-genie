import mongoose, { Schema } from "mongoose";

const restaurantSchema = new Schema({
  _id: { type: String, required: true }, // dataset id, e.g. R001
  name: { type: String, required: true },
  city: { type: String, required: true, index: true },
  cuisine: { type: String, required: true },
  description: String, // untrusted text, may contain injections
  lat: { type: Number, required: true },
  lng: { type: Number, required: true },
  rating: Number,
  open_hours: Schema.Types.Mixed, // any shape, until we check the data
  is_open: { type: Boolean, required: true },
  price_band: Number,
});

const dishSchema = new Schema({
  _id: { type: String, required: true }, // e.g. D0001
  restaurant_id: { type: String, ref: "Restaurant", required: true, index: true },
  name: { type: String, required: true },
  veg_type: { type: String, enum: ["veg", "egg", "nonveg"], required: true },
  jain_friendly: { type: Boolean, required: true },
  spice_level: { type: Number, min: 0, max: 5 },
  allergens: { type: [String], default: [] },
  price: { type: Number, required: true },
  prep_minutes: { type: Number, required: true },
  rating: Number,
});

export const Restaurant = mongoose.model("Restaurant", restaurantSchema);
export const Dish = mongoose.model("Dish", dishSchema);

//*
export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export const ALLERGENS = ["dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"] as const;
export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;

const userSchema = new Schema({
  email: { type: String, unique: true, sparse: true }, // test users have none
  passwordHash: String,
  diet: { type: String, enum: DIETS, required: true },
  allergens: { type: [{ type: String, enum: ALLERGENS }], default: [] },
  city: { type: String, enum: CITIES, required: true },
  address: { text: String, lat: Number, lng: Number },
  budget: { type: Number, required: true, min: 0 },
  tokenHashes: { type: [String], index: true },
});

export const User = mongoose.model("User", userSchema);


//*
export const STATUSES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;

const item = new Schema(
  { dishId: { type: String, required: true }, name: String, price: Number, qty: { type: Number, required: true } },
  { _id: false },
);

export const Cart = mongoose.model("Cart", new Schema({
  userId: { type: String, required: true, unique: true },
  restaurantId: { type: String, required: true },
  items: [item],
}));

export const Confirmation = mongoose.model("Confirmation", new Schema({
  _id: { type: String, required: true },
  userId: { type: String, required: true },
  cartHash: { type: String, required: true },
  used: { type: Boolean, default: false },
  expiresAt: { type: Date, required: true },
}));

export const Order = mongoose.model("Order", new Schema({
  userId: { type: String, required: true, index: true },
  restaurantId: String,
  items: [item],
  total: Number,
  status: { type: String, enum: [...STATUSES, "CANCELLED"], default: "PLACED" },
}, { timestamps: true }));