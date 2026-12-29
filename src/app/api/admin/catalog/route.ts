import { NextResponse } from "next/server";
import { denyUnlessAdmin, methodNotAllowed } from "@/lib/admin-guard";
import { deliveryRules } from "@/lib/cart";
import { loadMenu } from "@/lib/menu";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const denied = denyUnlessAdmin(req);
  if (denied) return denied;
  const menu = loadMenu();
  return NextResponse.json({
    itemCount: menu.items.length,
    restaurants: menu.restaurants.map((restaurant) => ({
      name: restaurant.name,
      cuisine: restaurant.cuisine,
      positions: restaurant.positions,
      branches: restaurant.branches,
      pickup_hours: restaurant.pickup_hours,
      delivery_hours: restaurant.delivery_hours,
    })),
    delivery: deliveryRules(),
    items: menu.items.map((item) => ({
      id: item.id,
      name: item.name,
      restaurant: item.restaurant,
      category: item.category,
      price_kzt: item.price_kzt,
      is_spicy: item.is_spicy,
      served_with_hot_pepper: item.served_with_hot_pepper,
      is_tea: item.is_tea,
    })),
  });
}

export async function POST(req: Request) {
  return denyUnlessAdmin(req) ?? methodNotAllowed();
}

export async function PATCH(req: Request) {
  return denyUnlessAdmin(req) ?? methodNotAllowed();
}

export async function DELETE(req: Request) {
  return denyUnlessAdmin(req) ?? methodNotAllowed();
}
