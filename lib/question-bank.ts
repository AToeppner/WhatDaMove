export const PREFERENCE_ASKS = [
  "location",
  "price",
  "cuisine",
  "service",
  "room",
  "drinks",
  "patio",
  "activity",
] as const;

export type PreferenceAsk = (typeof PREFERENCE_ASKS)[number];

export function isPreference(ask: string): ask is PreferenceAsk {
  return (PREFERENCE_ASKS as readonly string[]).includes(ask);
}

export function preferenceQuestion(ask: PreferenceAsk, company: string | null) {
  const who =
    company === "friends"
      ? "you and your friends"
      : company === "family" || company === "parents"
        ? "you and your family"
        : "you";
  if (ask === "location") {
    return "Do yall have a location preference? Downtown, Milledge, Normaltown, Five Points, campus, or anywhere in Athens?";
  }
  if (ask === "price") {
    return `What would ${who} prefer: a budget meal, a mid-range meal, an upscale meal, or no preference on price?`;
  }
  if (ask === "cuisine") {
    return "What sounds good to eat: Mexican, sushi, southern food, pizza, American, or no preference?";
  }
  if (ask === "service") {
    return "Do you want a sit-down dinner, somewhere casual, or no preference?";
  }
  if (ask === "room") {
    return "Do you want a room quiet enough to talk, a louder and more crowded lively spot, or no preference?";
  }
  if (ask === "drinks") {
    return `What kind of drinks would ${who} prefer: upscale cocktails, cheap beer and wells, or no preference?`;
  }
  if (ask === "patio") {
    return "Do you want a patio, somewhere indoors, or no preference?";
  }
  return "Do you want just the meal, or somewhere with something to do, like pool, darts, watching a big sports game, board games or live music?";
}

const ANSWER_CHOICES: Record<string, readonly string[]> = {
  location: ["Downtown", "Milledge", "Normaltown", "Five Points", "Campus", "Anywhere in Athens"],
  price: ["Budget meal", "Mid-range meal", "Upscale meal", "No preference"],
  cuisine: ["Mexican", "Sushi", "Southern food", "Pizza", "American", "No preference"],
  service: ["Sit-down dinner", "Somewhere casual", "No preference"],
  room: ["Quiet enough to talk", "A lively spot", "No preference"],
  drinks: ["Upscale cocktails", "Cheap beer and wells", "No preference"],
  patio: ["Patio", "Indoors", "No preference"],
  activity: ["Just the meal", "Pool", "Darts", "A big sports game", "Board games", "Live music"],
  outing: ["Dinner", "Drinks", "Something else"],
};

export function answerChoices(topic: string | null, dateText: string | null) {
  if (topic === "date") return dateText && /weekend/i.test(dateText) ? ["Saturday", "Sunday"] : [];
  const choices = topic ? ANSWER_CHOICES[topic] : undefined;
  return choices ? [...choices] : [];
}

export function replyMatchesPreference(ask: PreferenceAsk, text: string) {
  if (ask === "location") return /location preference/i.test(text) && /anywhere in athens/i.test(text);
  if (ask === "price") return /budget meal/i.test(text) && /mid-range meal/i.test(text) && /upscale meal/i.test(text);
  if (ask === "cuisine") return /southern food/i.test(text) && /mexican/i.test(text) && /pizza/i.test(text);
  if (ask === "service") return /sit-down dinner/i.test(text) && /somewhere casual/i.test(text);
  if (ask === "room") return /quiet enough to talk/i.test(text) && /lively spot/i.test(text);
  if (ask === "drinks") return /kind of drinks/i.test(text) && /upscale cocktails/i.test(text) && /cheap beer and wells/i.test(text);
  if (ask === "patio") return /\bpatio\b/i.test(text) && /\bindoors\b/i.test(text);
  return /\bpool\b/i.test(text) && /board games/i.test(text) && /live music/i.test(text);
}
