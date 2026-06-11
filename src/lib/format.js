export const CATEGORY_META = {
  restaurant: { label: "Restaurant", emoji: "🍽️" },
  movie: { label: "Movie", emoji: "🎬" },
  event: { label: "Event", emoji: "🎟️" },
  date_idea: { label: "Date idea", emoji: "💞" },
};

export const SLOT_META = {
  safe: { label: "Reliable favorite" },
  novel: { label: "New but trusted" },
  wildcard: { label: "Wildcard" },
};

export function priceLabel(tier) {
  if (!tier) return null;
  return "$".repeat(tier);
}

export function categoryLabel(c) {
  return CATEGORY_META[c]?.label ?? c;
}

export function categoryEmoji(c) {
  return CATEGORY_META[c]?.emoji ?? "•";
}
