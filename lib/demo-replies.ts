export const OPENING_MESSAGE =
  "Hi, I’m WhatDaMove, a chatbot specially designed to help your plans make it out of the group chat.";

export const MAX_MESSAGE_CHARS = 2000;

const DEMO_DISCLAIMER =
  "Demo mode uses scripted replies and the starter Athens venue list. Nothing here is live availability, and I can’t book anything yet.";

function has(text: string, ...needles: string[]) {
  return needles.some((needle) => text.includes(needle));
}

export function getDemoReply(userMessage: string, userTurnCount: number): string {
  const text = userMessage.toLowerCase();

  if (has(text, "reset", "start over", "new session")) {
    return `Say the word and hit the X in the corner to clear this tab’s chat. ${DEMO_DISCLAIMER}`;
  }

  if (has(text, "atlanta", "atlanta,", "savannah", "new york", "nyc", "boston")) {
    return `I only plan Athens, GA outings in this version. If you want to stay in Athens, tell me the date and how many people are coming. ${DEMO_DISCLAIMER}`;
  }

  if (has(text, "hotel", "airbnb", "lodging", "weekend trip", "two-night", "overnight")) {
    return `Overnight lodging is deferred for v1. I can still sketch an Athens evening. What’s the date, and is this a dinner, drinks, or a full night out? ${DEMO_DISCLAIMER}`;
  }

  if (has(text, "under 21", "not 21", "minors", "nobody is 21", "we're 20", "we are 20")) {
    return `Got it—I’ll keep this alcohol-light. For a student-friendly bite, Ahi Hibachi & Poke is on the starter list, but prices aren’t verified. What day are you going, and how many people?`;
  }

  if (has(text, "can't make", "cannot make", "no overlap", "doesn't work", "doesnt work", "conflict")) {
    return `There isn’t a shared window yet, so I won’t drop anyone silently. Want to try another day, or is a smaller group okay?`;
  }

  if (has(text, "italian", "wine list", "parents", "zz")) {
    if (userTurnCount < 2) {
      return `Nice Italian with a wine list is a good parents-weekend brief. ZZ & Simone’s is a researched candidate (Resy, parties up to 8 on the site we checked)—not an automatic pick. What’s the exact date, and how many people including you?`;
    }
    return `Here’s a demo outline, not a booking:\n\n1. Parents’ Italian — ZZ & Simone’s (1540 S Lumpkin St). Official reservations: zzandsimones.com/reservations. Hours on file: dinner 5–9pm Sun–Thu, 5–10pm Fri–Sat; Sunday brunch 10:30am–2pm. Confirm that night before you go.\n\nI only have one well-supported Italian option in the starter set, so I won’t invent two more. Want a nearby drinks stop afterward, or a different cuisine? ${DEMO_DISCLAIMER}`;
  }

  if (has(text, "mexican", "tex-mex", "margarita", "trivia")) {
    if (userTurnCount < 2) {
      return `Food and drinks in Athens—got it. Paloma Park is the Tex-Mex / margarita spot on the starter list; they publish a Tuesday $5 house margarita, but that needs a recheck and I don’t have a verified trivia time. What’s the calendar date, and how many people?`;
    }
    return `Demo outline (proposed plan, not confirmed):\n\n1. Tex-Mex + cheap margs — Paloma Park, 235 W Washington St. Published Tuesday house margarita $5 (recheck). Happy-hour pitchers $8 Tue–Sun 3–6pm, excluding game days.\n2. Later drinks — Allgood Lounge is 21+, 256 E Clayton St, typically 4pm–2am Mon–Thu. No verified specials.\n\nI don’t have a verified Tuesday trivia night, so I’m not filling a third slot with a made-up activity. If you want live music instead, 40 Watt is ticketed by show. ${DEMO_DISCLAIMER}`;
  }

  if (has(text, "tuesday")) {
    return `I’ll treat “Tuesday” as a weekday, not a calendar date yet. Which Tuesday (for example Oct 20, 2026), how many people, and is this dinner, drinks, or both?`;
  }

  if (has(text, "budget", "$", "dollars", "cheap", "paying")) {
    return `Is that amount per person or for the whole group, and does it include food, drinks, tax, and tip? I won’t guess a total from missing prices.`;
  }

  if (has(text, "allergy", "allergic", "peanut", "gluten", "vegan")) {
    return `I’ll treat that as a hard constraint and I still won’t promise kitchen safety—you’d confirm with the venue. Trappeze Pub lists a vegan-modifiable Veggie Reuben on the published menu. Date and party size?`;
  }

  if (userTurnCount >= 3) {
    return `I have enough to keep going, but demo mode won’t rank live options. Tell me the date, party size, and whether you want dinner, a bar, or both, and I’ll stay within the starter Athens list. ${DEMO_DISCLAIMER}`;
  }

  return `I can work with that. To check feasibility I need the outing date (not just “this week”) and how many people. Anything else that’s a hard limit—budget ceiling, allergy, 21+ or not?`;
}
