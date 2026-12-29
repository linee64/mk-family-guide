import { getItem, loadMenu } from "./menu";

const PHOTOS: Record<string, string> = {
  MK008: "/images/dishes/mk008-pilaf.jpg",
  MK009: "/images/dishes/mk009-doner.jpg",
  MK273: "/images/dishes/mk273-caesar.jpg",
  MK279: "/images/dishes/mk279-lagman.jpg",
  MK302: "/images/dishes/mk302-plov.jpg",
  MK306: "/images/dishes/mk306-kuyrdak.jpg",
  MK327: "/images/dishes/mk327-beshbarmak.jpg",
  MK329: "/images/dishes/mk329-tashkent.jpg",
};

export type LandingDish = {
  id: string;
  name: string;
  restaurant: string;
  price_kzt: number;
  portion: string;
  photo: string;
  spiciness: string;
  served_with_hot_pepper: boolean;
  name_description_conflict: boolean;
  description: string;
};

export type LandingDemo = {
  dishes: LandingDish[];
  cityFree: number;
  suburbFree: number;
  courierFrom: number;
  hours: string;
  itemCount: number;
  restaurantCount: number;
};

function requireDish(id: string): LandingDish {
  const item = getItem(id);
  const photo = PHOTOS[id];
  if (!item || !photo) {
    throw new Error(`Landing dish ${id} is missing from the menu or photo map.`);
  }
  return {
    id: item.id,
    name: item.name,
    restaurant: item.restaurant,
    price_kzt: item.price_kzt,
    portion: item.portion,
    photo,
    spiciness: item.spiciness,
    served_with_hot_pepper: item.served_with_hot_pepper,
    name_description_conflict: item.name_description_conflict,
    description: item.description,
  };
}

export function loadLandingDemo(): LandingDemo {
  const menu = loadMenu();
  return {
    dishes: Object.keys(PHOTOS).map(requireDish),
    cityFree: menu.delivery.free_from_city_kzt,
    suburbFree: menu.delivery.free_from_suburb_kzt,
    courierFrom: menu.delivery.courier_from_kzt,
    hours: menu.delivery.hours,
    itemCount: menu.items.length,
    restaurantCount: menu.restaurants.length,
  };
}

export function dishById(dishes: LandingDish[], id: string): LandingDish {
  const dish = dishes.find((row) => row.id === id);
  if (!dish) throw new Error(`Unknown landing dish ${id}`);
  return dish;
}
