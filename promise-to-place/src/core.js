// Promise to Place — review engine core (pure logic, no Forge imports).
// Implements the deterministic half of design v0.2: structural chunking,
// the verbatim quote gate, value parsing FROM THE QUOTE TEXT (the LLM may
// propose a claim, but numbers are parsed here, never taken from the LLM),
// and the deterministic cross-checks for time-use / promise / access-rule
// claims plus dependency / availability / service-window claims. The agent
// (Rovo) does semantic extraction; everything in this file is
// machine-checkable.

// ---------------------------------------------------------------------------
// Structural chunking: split on markdown/heading structure and table blocks.
// Every character of the source must land in exactly one chunk — coverage is
// proven by comparing the summed chunk lengths against the source length.
// ---------------------------------------------------------------------------
function chunkText(text) {
  const lines = (text || "").split("\n");
  const chunks = [];
  let heading = "(preamble)";
  let buf = [];
  const flush = () => {
    const t = buf.join("\n").trim();
    if (t) chunks.push({ heading, text: t });
    buf = [];
  };
  for (const line of lines) {
    const m = line.match(/^#{1,4}\s+(.*)$/);
    if (m) {
      flush();
      heading = m[1].trim();
    }
    buf.push(line);
  }
  flush();
  return chunks.map((c, i) => ({ chunkId: `c${i}`, heading: c.heading, text: c.text }));
}

// ---------------------------------------------------------------------------
// Quote gate: a claim's quote must be a verbatim substring of the source
// document text. Whitespace-collapsed matching is accepted as a fallback
// (HTML-to-text conversion changes line breaks) and is reported as such.
// ---------------------------------------------------------------------------
const NAMED_ENTITIES = {
  ndash: "–", mdash: "—", middot: "·", rarr: "→", hellip: "…",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
};
function decodeEntities(s) {
  return (s || "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-zA-Z]+);/g, (m, name) => NAMED_ENTITIES[name] || m);
}

function collapseWs(s) {
  return (s || "").replace(/\s+/g, " ").trim();
}
function verifyQuote(docText, quote) {
  if (!quote) return { ok: false, mode: null };
  if (docText.includes(quote)) return { ok: true, mode: "exact" };
  if (collapseWs(docText).includes(collapseWs(quote))) return { ok: true, mode: "whitespace" };
  return { ok: false, mode: null };
}

// ---------------------------------------------------------------------------
// Value parsing from the quote text only.
// Times: HH:MM. Intervals: "from X to Y", "X–Y", "X to Y", "X-Y".
// Audience: public / staff_only / not_public / unstated (lexicon-based).
// ---------------------------------------------------------------------------
function toMinutes(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}
function fmtTime(min) {
  // Minutes may run past 1440 for overnight intervals; the clock face wraps.
  const wrapped = ((min % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

// Dates in quotes: ISO (2026-08-01), "1 August 2026", "August 1, 2026", and
// year-less "1 August" / "August 1". Parsed from the quote text only, like
// every other value. dateKey is comparable ("2026-08-01", or "--08-01" when
// the quote gives no year); two claims are only known to be on different
// days when both carry a date and the keys differ (a year-less key matches
// the same month/day in any year).
const MONTHS = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7,
  august: 8, september: 9, october: 10, november: 11, december: 12,
  jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9,
  oct: 10, nov: 11, dec: 12,
};
const MONTH_RE = Object.keys(MONTHS).join("|");
function parseDate(quote) {
  const q = String(quote || "");
  let m = q.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (m) {
    const [, y, mo, d] = m;
    if (Number(mo) >= 1 && Number(mo) <= 12 && Number(d) >= 1 && Number(d) <= 31) {
      return { dateKey: `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`, dateText: m[0] };
    }
  }
  m = q.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_RE})\\b(?:\\s*,?\\s*(\\d{4}))?`, "i"));
  if (!m) {
    m = q.match(new RegExp(`\\b(${MONTH_RE})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\s*:)(?:\\s*,?\\s*(\\d{4}))?`, "i"));
    if (m) m = [m[0], m[2], m[1], m[3]];
  }
  if (m) {
    const day = Number(m[1]);
    const month = MONTHS[m[2].toLowerCase()];
    if (day >= 1 && day <= 31 && month) {
      const mm = String(month).padStart(2, "0");
      const dd = String(day).padStart(2, "0");
      return { dateKey: m[3] ? `${m[3]}-${mm}-${dd}` : `--${mm}-${dd}`, dateText: m[0].trim() };
    }
  }
  return null;
}
function datesCompatible(a, b) {
  // Unknown date on either side: cannot prove different days, keep the
  // same-day assumption. Both known and different: no overlap, ever.
  if (!a || !b || !a.dateKey || !b.dateKey) return true;
  if (a.dateKey === b.dateKey) return true;
  const monthDay = (k) => k.slice(-5);
  if (monthDay(a.dateKey) !== monthDay(b.dateKey)) return false;
  // Same month/day; compatible unless both years are known and differ.
  return a.dateKey.startsWith("--") || b.dateKey.startsWith("--");
}
// Times may be written 13:00, 1:00 PM or 1pm. Meridiem forms are converted
// here, from the quote text; a bare 1:00 remains 01:00 and is never guessed
// into the afternoon.
// Real documents write 7.30pm, 10.00am, 12 noon, 6-9:00 pm, and Japanese
// manuals use fullwidth colons (10：00) and wave ranges (9:00～20:00).
// Parsing normalizes a copy; the quote itself stays verbatim.
const TIME_RE = /\b(1[0-2]|0?[1-9])(?:[:.]([0-5]\d))?\s*([ap])\.?m\.?\b|\b([01]?\d|2[0-3]):([0-5]\d)\b|\b(12)\s*(noon|midnight)\b|\b(noon|midnight)\b/gi;

function findTimes(quote) {
  const q = String(quote || "").replace(/：/g, ":").replace(/～/g, "~");
  const out = [];
  for (const m of q.matchAll(TIME_RE)) {
    let minutes;
    if (m[3]) {
      let hour = Number(m[1]) % 12;
      if (m[3].toLowerCase() === "p") hour += 12;
      minutes = hour * 60 + Number(m[2] || 0);
    } else if (m[4] != null) {
      minutes = Number(m[4]) * 60 + Number(m[5]);
    } else {
      const word = (m[7] || m[8] || "").toLowerCase();
      minutes = word === "noon" ? 720 : 0;
    }
    if (!out.some((t) => t.minutes === minutes)) out.push({ minutes, text: m[0], index: m.index });
  }
  // Bare-hour range start inherits the end's meridiem: "6-9:00 pm" is
  // 18:00-21:00, "11-1pm" is 11:00-13:00. Only when the bare hour sits
  // immediately before a range dash into a meridiem time.
  const bare = q.match(/\b(1[0-2]|0?[1-9])\s*[-–—~]\s*(?:1[0-2]|0?[1-9])(?:[:.][0-5]\d)?\s*([ap])\.?m\.?\b/i);
  if (bare && out.length) {
    let hour = Number(bare[1]) % 12;
    if (bare[2].toLowerCase() === "p") hour += 12;
    let start = hour * 60;
    const end = out[0].minutes;
    if (start >= end && start >= 720) start -= 720; // 11-1pm: start is am
    if (start < end && !out.some((t) => t.minutes === start)) {
      out.unshift({ minutes: start, text: bare[1], index: bare.index });
    }
  }
  return out;
}

// Weekday scope of a quote: "Monday to Friday", "weekdays", "Saturday",
// 平日/土日. A window stated for weekdays says nothing about Saturday;
// the checker must not confirm across a weekday mismatch.
const WEEKDAY_NAMES = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
function parseWeekdays(quote) {
  const q = String(quote || "").toLowerCase();
  const days = new Set();
  const range = q.match(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s*(?:to|through|[-–—])\s*(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/);
  if (range) {
    let i = WEEKDAY_NAMES.indexOf(range[1]);
    const end = WEEKDAY_NAMES.indexOf(range[2]);
    for (let n = 0; n < 7; n++) { days.add(i); if (i === end) break; i = (i + 1) % 7; }
  }
  WEEKDAY_NAMES.forEach((name, i) => { if (new RegExp(`\\b${name}s?\\b`).test(q)) days.add(i); });
  if (/\bweekdays?\b/.test(q) || q.includes("平日")) [0, 1, 2, 3, 4].forEach((d) => days.add(d));
  if (/\bweekends?\b/.test(q) || q.includes("土日")) [5, 6].forEach((d) => days.add(d));
  if (q.includes("毎日")) [0, 1, 2, 3, 4, 5, 6].forEach((d) => days.add(d));
  return days.size && days.size < 7 ? [...days].sort((a, b) => a - b) : null;
}
function weekdayRelation(a, b) {
  const wa = a && a.weekdays, wb = b && b.weekdays;
  if (!wa && !wb) return "same";
  if (!wa || !wb) return "partial"; // one side scoped, other silent
  const inter = wa.filter((d) => wb.includes(d));
  if (!inter.length) return "disjoint";
  return inter.length === wa.length && inter.length === wb.length ? "same" : "partial";
}

function parseTimes(quote) {
  const hits = findTimes(quote);
  const date = parseDate(quote);
  const weekdays = parseWeekdays(quote);
  const dateFields = {
    ...(date ? { dateKey: date.dateKey, dateText: date.dateText } : {}),
    ...(weekdays ? { weekdays } : {}),
  };
  if (hits.length === 0) return { kind: "none", ...dateFields };
  if (hits.length === 1) return { kind: "point", at: hits[0].minutes, atText: hits[0].text, ...dateFields };
  // Interval: first two distinct times, in textual order. An end earlier
  // than the start is an overnight interval (22:00-02:00 ends next day)
  // when the resulting span is plausible (<= 18h); a longer implied span
  // means the quote listed the times out of order, so fall back to
  // min/max. Overnight ends are stored past 1440 so comparisons and
  // overlap arithmetic stay linear; fmtTime wraps for display.
  const a = hits[0].minutes;
  const b = hits[1].minutes;
  if (b < a && b + 1440 - a <= 18 * 60) {
    return { kind: "interval", start: a, end: b + 1440, overnight: true, startText: fmtTime(a), endText: fmtTime(b), ...dateFields };
  }
  const start = Math.min(a, b);
  const end = Math.max(a, b);
  return { kind: "interval", start, end, startText: fmtTime(start), endText: fmtTime(end), ...dateFields };
}

const AUDIENCE_LEXICON = [
  { re: /restricted to [^.]*\b(?:staff|personnel|crew)\b|\b(?:staff|employees|crew|authorized personnel|authorised personnel)[- ]only\b|\bproduction[- ]staff[- ]only\b/i, value: "staff_only" },
  { re: /closed to (?:the )?(?:public|attendees|guests|visitors)|not open to (?:the )?(?:public|attendees|guests|visitors)|no (?:public )?(?:access|admission)\b/i, value: "not_public" },
  { re: /opens? to (?:the )?(?:public|attendees|guests|visitors|ticket holders)|doors open|door opening|gates open|public admission|(?:admission|entry) (?:begins|starts)|(?:attendees|visitors|guests) may enter|開場|開演|一般入場/i, value: "public" },
  { re: /関係者以外[^。]*立入禁止|立入禁止|staff[- ]only|production crew only/i, value: "staff_only" },
];
function parseAudience(quote) {
  for (const rule of AUDIENCE_LEXICON) {
    if (rule.re.test(quote)) return rule.value;
  }
  return "unstated";
}

// Access-rule polarity: "must not ... until ..." => prohibited_until, with
// condition references extracted lexically (which activity / handover).
const ACTIVITY_LEXICON = [
  ["sound check", /sound ?check/i],
  ["rehearsal", /rehearsal/i],
  ["setup", /set ?up|setup|installation/i],
  ["cleaning", /cleaning/i],
  ["maintenance", /maintenance/i],
  ["inspection", /inspection/i],
  ["training", /training/i],
  ["handover", /hand(?:ed)? over|handed[^.]{0,40}\bover\b|handover/i],
  ["private hire", /private (?:hire|event|booking)/i],
  ["filming", /filming|recording/i],
];
function parseActivities(quote) {
  return ACTIVITY_LEXICON.filter(([, re]) => re.test(quote || "")).map(([name]) => name);
}

function parseAccessRule(quote) {
  const prohibitedUntil =
    /must not|shall not|may not|not be opened|cannot be opened|do not (?:open|admit)|no (?:public )?(?:admission|access)|remains (?:locked|closed)|must remain (?:locked|closed)|will not open|not open to|kept closed|stay(?:s)? closed/i.test(quote) &&
    /until|before|only after/i.test(quote);
  const startsOnlyAfter = /starts only after|only after/i.test(quote);
  const lockedByDefault = /remains locked|kept locked|stays locked|locked at all times|locked throughout|locked by default|must remain locked|\bis locked\b[^.]*\bexcept\b|施錠|立入禁止/i.test(quote);
  const activities = parseActivities(quote);
  return {
    polarity: prohibitedUntil ? "prohibited_until" : lockedByDefault ? "locked_by_default" : startsOnlyAfter ? "starts_only_after" : "other",
    activities,
    mentionsSoundCheck: activities.includes("sound check"),
    mentionsHandover: activities.includes("handover"),
    mentionsLocked: /locked/i.test(quote),
  };
}

// Entity keys are deliberately boring about case and punctuation, but a
// parenthetical qualifier is part of the identity: "Main Hall (North)"
// and "Main Hall (South)" are different halls, and stripping the
// qualifier made them exact matches (Issue #21, functional P0-1). A
// qualified name can still alias-join its unqualified form (token
// subset), which caps the finding at needs-human instead of confirming.
function normalizeEntity(entity) {
  return String(entity || "")
    .normalize("NFKC")
    .toLowerCase()
    // Keep Unicode letters/numbers. The previous ASCII-only class erased
    // Japanese entity names entirely, which made distinct entities share
    // the empty key and made quote.includes("") vacuously true.
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function entityTokens(entity) {
  const normalized = normalizeEntity(entity);
  return normalized ? normalized.split(" ") : [];
}

function entityAliasKey(entity) {
  const tokens = entityTokens(entity);
  while (tokens.length > 1 && ["the", "a", "an"].includes(tokens[0])) tokens.shift();
  return tokens.join(" ");
}

// Exact entity identity and alias identity are deliberately different
// strengths of evidence. An article difference ("the east entrance") or a
// token-subset name ("east entrance" / "east entrance step-free route") is
// useful for surfacing a possible relation, but it is not proof that two
// documents name the same entity. Callers therefore cap every finding that
// depends on an alias join at needs-human; alias matching can never create
// a confirmed conflict or an evidence gap.
// Generic nouns name a category, not an identity. A scanner fallback or
// a model label of "entrance" / "doors" must never exact-join two
// documents into a confirmed conflict: generic-to-generic is at most an
// alias, which callers cap at needs-human (Issue #21, functional P0-1).
const GENERIC_ENTITIES = new Set([
  "entrance", "entrances", "door", "doors", "gate", "gates", "hall",
  "halls", "room", "rooms", "route", "access", "venue", "space",
  "service", "equipment", "kit", "key", "entrance key",
  "step free access", "scheduled use", "booked space",
  "contracted service", "call out service", "setup equipment",
  "assumed arrangement", "documented arrangement", "moved programme",
  "decision", "service hours", "access route",
  // Audience / event / document / activity words (final-audit P0-2).
  // These appear in almost every quote of a festival corpus, so a
  // model that labels three different halls "public" / "festival" /
  // "programme" / "sound check" would otherwise exact-join them into
  // a confirmed conflict: appearing in every quote is not identity.
  "public", "audience", "visitor", "visitors", "guest", "guests",
  "staff", "volunteer", "volunteers", "attendee", "attendees",
  "crowd", "people", "festival", "programme", "program", "event",
  "show", "performance", "concert", "schedule", "timetable", "plan",
  "sound check", "check", "setup", "set up", "handover", "rehearsal",
  "admission", "opening", "closing",
  // Circulation and building parts: a category of place, not a name.
  "lobby", "corridor", "building", "foyer", "staircase", "stairs",
  "floor", "area", "zone", "site", "grounds", "car park", "parking",
  "office", "kitchen", "toilet", "toilets", "stage", "park",
  "garden", "courtyard", "plaza", "square", "street", "road",
  "bridge", "platform", "gallery", "studio", "workshop", "classroom",
  "main entrance", "front entrance", "back entrance",
  "rear entrance", "side entrance", "public entrance",
  "step free entrance", "accessible entrance", "main door",
  "front door", "back door", "rear door", "side door",
  "入口", "扉", "施設", "開場", "搬入", "利用時間", "玄関",
  "正面入口", "裏口", "会場", "建物", "ロビー", "廊下", "観客",
  "来場者", "プログラム", "フェスティバル", "サウンドチェック",
  "ホール", "部屋", "出口",
]);
// Positional / property modifiers do not distinguish one access
// point from another across documents: every building has a main
// entrance and a front door. Directional modifiers do distinguish
// (east entrance vs west entrance both occur in the corpus), and a
// modifier in front of a bookable space is how the corpus names
// that space (Main Hall, Community Room, Harbor Park), so stripping
// applies only when the remaining head is an access/circulation
// noun or another generic phrase.
const WEAK_ENTITY_MODIFIERS = new Set([
  "main", "front", "back", "rear", "side", "public", "step", "free",
  "accessible", "general", "whole", "entire", "same", "other",
  "scheduled", "booked", "contracted", "assumed", "documented",
  "moved", "stepfree",
]);
const ACCESS_HEAD_NOUNS = new Set([
  "entrance", "entrances", "door", "doors", "gate", "gates",
  "route", "access", "lobby", "corridor", "foyer", "staircase",
  "stairs",
]);
// A phrase whose head names an activity, an event, a document or an
// audience is not a place/service identity, whatever modifier the
// model put in front of it ("festival programme", "public
// admission", "production staff", "rain plan").
const NON_IDENTITY_HEAD_NOUNS = new Set([
  "check", "programme", "program", "festival", "event", "show",
  "performance", "concert", "rehearsal", "schedule", "timetable",
  "admission", "plan", "decision", "arrangement", "hours",
  "opening", "closing", "setup", "handover", "delivery",
  "deliveries", "public", "audience", "visitors", "staff",
  "volunteers", "attendees",
]);
// Single-token Latin entity with no proper-name form in the quotes:
// "lobby" / "building" / any other common noun the finite list above
// has not thought of. A capitalised occurrence that is not
// sentence-initial is proper-name evidence ("the Harbor opens");
// sentence-initial capitalisation and the model's own label casing
// prove nothing. CJK names carry no case signal and are judged by
// the list above only (東入口 stays an identity, 入口 does not).
function singleTokenLacksProperNameForm(entity, quotes) {
  const key = entityAliasKey(entity);
  if (!key || key.includes(" ")) return false;
  if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(key)) return false;
  let seen = false;
  for (const quote of quotes || []) {
    const text = String(quote || "");
    const tokenPattern = /[\p{L}\p{N}]+/gu;
    let match;
    while ((match = tokenPattern.exec(text)) !== null) {
      if (match[0].toLowerCase() !== key) continue;
      seen = true;
      const before = text.slice(0, match.index).trimEnd();
      const sentenceInitial = before === "" || /[.!?。！？:：;；\n]$/.test(before);
      const properForm = /^[A-Z][a-z]/.test(match[0]) || /[a-z][A-Z]/.test(match[0]);
      if (properForm && !sentenceInitial) return false;
    }
  }
  return seen;
}
// A distinguishing modifier + access head is a specific place, even
// with weak qualifiers around it: "east entrance", "step-free east
// entrance", "west door", "main entrance" name one access point when
// the quote names it (entity-in-quote proof still applies separately).
// Bare "entrance" / "door" and property-only forms ("step-free
// entrance", "front door") stay generic.
const DISTINGUISHING_ACCESS_MODIFIERS = new Set([
  "east", "west", "north", "south", "main",
]);
function qualifiedAccessCore(alias) {
  const tokens = String(alias || "").split(" ").filter(Boolean);
  for (let i = 0; i + 1 < tokens.length; i++) {
    if (DISTINGUISHING_ACCESS_MODIFIERS.has(tokens[i]) &&
        ACCESS_HEAD_NOUNS.has(tokens[i + 1])) {
      return `${tokens[i]} ${tokens[i + 1]}`;
    }
  }
  return null;
}
function isQualifiedSpecificAccessEntity(alias) {
  return qualifiedAccessCore(alias) !== null;
}
function isGenericEntity(entity, quotes) {
  // Articles are not identity: "the entrance" is as generic as
  // "entrance" (Issue #21 comment 7810694107 bypass 2).
  const alias = entityAliasKey(entity);
  if (!alias) return false;
  if (isQualifiedSpecificAccessEntity(alias)) return false;
  if (GENERIC_ENTITIES.has(alias)) return true;
  const tokens = alias.split(" ");
  if (tokens.length > 1) {
    if (NON_IDENTITY_HEAD_NOUNS.has(tokens[tokens.length - 1])) return true;
    if (tokens.every((token) => GENERIC_ENTITIES.has(token))) return true;
    let rest = [...tokens];
    while (rest.length > 1 && WEAK_ENTITY_MODIFIERS.has(rest[0])) rest.shift();
    // "main building" / "public park" strip to a generic noun, but
    // "main hall" / "front room" do not: hall/room are the bookable
    // spaces the corpus names with a modifier (Main Hall).
    const bookableSpaceHead = ["hall", "halls", "room", "rooms"]
      .includes(rest[rest.length - 1]);
    if (rest.length < tokens.length && !bookableSpaceHead &&
        (GENERIC_ENTITIES.has(rest.join(" ")) ||
         ACCESS_HEAD_NOUNS.has(rest[rest.length - 1]))) return true;
  }
  return singleTokenLacksProperNameForm(entity, quotes);
}
function entityMatch(left, right) {
  const leftKey = normalizeEntity(left);
  const rightKey = normalizeEntity(right);
  if (!leftKey || !rightKey) return null;
  if (leftKey === rightKey) return isGenericEntity(leftKey) ? "alias" : "exact";
  const leftAlias = entityAliasKey(left);
  const rightAlias = entityAliasKey(right);
  const leftCore = qualifiedAccessCore(leftAlias);
  if (leftCore && leftCore === qualifiedAccessCore(rightAlias)) {
    // Exact only when the extra tokens are weak qualifiers
    // ("step-free east entrance" = "east entrance"); an article
    // difference or a suffix ("... step-free route") stays alias.
    const coreTokens = new Set(leftCore.split(" "));
    const extrasOk = [left, right].every((name) =>
      normalizeEntity(name).split(" ").filter(Boolean)
        .every((t) => coreTokens.has(t) || WEAK_ENTITY_MODIFIERS.has(t)));
    if (extrasOk) return "exact";
  }
  if (leftAlias && leftAlias === rightAlias) return "alias";
  const leftTokens = new Set(leftAlias.split(" ").filter(Boolean));
  const rightTokens = new Set(rightAlias.split(" ").filter(Boolean));
  const smaller = leftTokens.size <= rightTokens.size ? leftTokens : rightTokens;
  const larger = smaller === leftTokens ? rightTokens : leftTokens;
  // Require at least two tokens for containment. A one-token substring is
  // too weak (and, for CJK names without spaces, often a different place).
  if (smaller.size >= 2 && [...smaller].every((token) => larger.has(token))) return "alias";
  return null;
}

function combineEntityMatches(matches) {
  if (matches.some((match) => !match)) return null;
  return matches.some((match) => match === "alias") ? "alias" : "exact";
}

function capFindingForEntityMatch(finding, match, names) {
  if (match !== "alias") return finding;
  const aliases = [...new Set((names || []).filter(Boolean).map(String))];
  // A generic entity alias-joins with itself ("public" = "public"):
  // the names do not differ, the word simply is not an identity.
  // Say so, and carry the machine-readable reason for the board.
  if (isGenericEntity(finding.entity)) {
    return {
      ...finding,
      type: "needs_human_judgement",
      entityMatch: "alias",
      entityAliases: aliases,
      downgradeReason: "generic_entity",
      detail:
        `${finding.detail || ""} Capped at needs-human judgement: the entity ` +
        `"${finding.entity}" is a generic noun, not a proved identity: a common ` +
        "word appearing in every quote does not prove the documents name the " +
        "same place or service, so no confirmed conflict or evidence gap is claimed.",
    };
  }
  const nameText = aliases.length >= 2
    ? ` Entity names differ (${aliases.map((name) => `\"${name}\"`).join(" vs ")});`
    : " Entity names differ;";
  return {
    ...finding,
    type: "needs_human_judgement",
    entityMatch: "alias",
    entityAliases: aliases,
    detail:
      `${finding.detail || ""}${nameText} this alias match is not treated as exact ` +
      "entity identity, so no confirmed conflict or evidence gap is claimed.",
  };
}

function quoteContainsEntity(quote, entity) {
  const entityKey = normalizeEntity(entity);
  if (!entityKey) return false;
  const quoteKey = normalizeEntity(quote);
  if (!quoteKey) return false;
  if (entityKey.includes(" ")) {
    return ` ${quoteKey} `.includes(` ${entityKey} `);
  }
  // A single CJK token has no word boundaries in the normalized text, so a
  // substring check is the only available signal. A single Latin token must
  // match a whole token, not a prefix of another word.
  if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(entityKey)) {
    return quoteKey.includes(entityKey);
  }
  return quoteKey.split(" ").includes(entityKey);
}

function claimEntityMatch(claim, entity) {
  const candidates = [claim?.entity, claim?.targetEntity, claim?.serviceEntity].filter(Boolean);
  let sawAlias = false;
  for (const candidate of candidates) {
    const match = entityMatch(candidate, entity);
    if (match === "exact") return "exact";
    if (match === "alias") sawAlias = true;
  }
  return sawAlias ? "alias" : null;
}

function parseDurationMinutes(quote) {
  const q = String(quote || "").toLowerCase();
  const hourMinute = q.match(/\b(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\s*(?:and\s*)?(\d+)\s*(?:minutes?|mins?)\b/);
  if (hourMinute) return Math.round(Number(hourMinute[1]) * 60 + Number(hourMinute[2]));
  const hours = q.match(/\b(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\b/);
  if (hours) return Math.round(Number(hours[1]) * 60);
  const minutes = q.match(/\b(\d+)\s*(?:minutes?|mins?)\b/);
  if (minutes) return Number(minutes[1]);
  return null;
}

function firstTimeAfter(quote, pattern) {
  const m = String(quote || "").match(pattern);
  if (!m) return null;
  const times = findTimes(m[0]);
  return times.length ? times[times.length - 1].minutes : null;
}

// Semantic features are parsed from the verified quote, not accepted from
// the extracting model. The model may propose links (subject / dependsOn /
// targetEntity / serviceEntity); polarity, deadlines, assumption status and
// durations below all come from the quote text itself.
function parseClaimSemantics(type, quote) {
  const q = String(quote || "");
  const times = parseTimes(q);
  const TIME = String.raw`(?:(?:1[0-2]|0?[1-9])(?:[:.][0-5]\d)?\s*[ap]\.?m\.?|(?:[01]?\d|2[0-3])[:：][0-5]\d|12\s*(?:noon|midnight))`;
  // "setup must finish by T" / "installation complete no later than T" are
  // the same leg as "set up before T"; a bare "finish by T" with no setup
  // context is not.
  const setupDeadline =
    firstTimeAfter(q, new RegExp(String.raw`(?:set up|setup|installation|tested|ready|installed|operational)[^.]{0,120}?\b(?:before|by|no later than)\s+` + TIME + String.raw`\b`, "i")) ??
    firstTimeAfter(q, new RegExp(String.raw`(?:set up|setup|installation)[^.]{0,100}?\b(?:finish(?:ed)?|complete[d]?)\b[^.]{0,60}?\b(?:before|by|no later than)\s+` + TIME + String.raw`\b`, "i"));
  const decisionDeadline =
    firstTimeAfter(q, new RegExp(String.raw`(?:decides?|decision|switching|switch)[^.]{0,120}?\bby\s+` + TIME + String.raw`\b`, "i")) ??
    firstTimeAfter(q, new RegExp(String.raw`decision[^.]{0,60}?\bdeadline\b[^.]{0,40}?\b` + TIME + String.raw`\b`, "i"));
  // Out-of-hours non-coverage, however phrased. A negated booking of the
  // people who would do the work ("no engineer booked") is the same fact
  // as "call-out not booked"; neither may double as a documented
  // arrangement, so documentedArrangement excludes negated bookings.
  const negatedBooking =
    /\bnot (?:currently )?booked\b|\bunbooked\b|\bno (?:call[- ]?out|engineer|technician|supplier|cover(?:age)?)\b[^.]{0,40}\b(?:booked|arranged)\b|\bno (?:call[- ]?out|engineer|technician)\b[^.]{0,30}\bbooked\b/i.test(q);
  const noOutsideCoverage =
    (/outside those hours|outside (?:the|contracted|service) hours|out[- ]of[- ]hours|beyond (?:those|the|contracted|service) hours|after (?:contracted|service) hours/i.test(q) &&
      /not currently booked|not booked|no call[- ]?out|separate arrangement|not covered|no cover(?:age)?\b/i.test(q)) ||
    (/\bcall[- ]?out\b/i.test(q) && negatedBooking) ||
    /\bno (?:engineer|technician|supplier) (?:is |has been )?booked\b/i.test(q);
  const documentedArrangement =
    !noOutsideCoverage &&
    !negatedBooking &&
    (/\b(?:booked|arranged|contracted|confirmed)\b[^.]{0,100}\b(?:set up|setup|attend|install|test)\b/i.test(q) ||
      /\b(?:technician|engineer|supplier)\b[^.]{0,80}\b(?:booked|arranged|scheduled|contracted|confirmed)\b[^.]{0,80}\b(?:set up|setup|attend|install|test)\b/i.test(q) ||
      /\b(?:set up|setup|installation)\b[^.]{0,40}\b(?:is|has been|was)\b[^.]{0,20}\b(?:booked|arranged|confirmed)\b/i.test(q)) &&
    !/\bassume[sd]?\b|\bassumption\b/i.test(q);
  return {
    // "not unavailable" is a double negation and "booked but released"
    // is no longer booked; neither may parse as a booking fact.
    booked: /\bbooked\b|\breserved\b|\boccupied\b|\bin use\b|\bunavailable\b|\bnot available\b|\bhired (?:out|by)\b|closed for (?:a )?private/i.test(q) && !negatedBooking &&
      !/\bnot unavailable\b/i.test(q) && !/\b(?:but|was|has been|now) released\b|\breleased from\b/i.test(q) &&
      !/\bcancelled\b|\bcanceled\b/i.test(q),
    available:
      !/\bnot available\b|\bunavailable\b/i.test(q) &&
      /\bavailable\b|\bfree\b|\bvacant\b|\bopen for (?:booking|hire)\b|\b(?:hiring|opening|operating) (?:times|hours)\b/i.test(q),
    scheduledStart:
      (/\bscheduled to start\b|\b(?:starts?|begins?|opens?|moves?)\b[^.]{0,80}\b(?:in|at)\b|\bdoors open\b|\b(?:admission|entry) (?:begins|starts)\b/i.test(q)) && times.kind !== "none",
    setupRequired: /\bset up\b|\bsetup\b|\binstalled\b|\binstallation\b|\btested\b/i.test(q),
    setupDeadline,
    decisionDeadline,
    assumed: /\bassume[sd]?\b|\bassumption\b/i.test(q),
    move: /\bmoves?\b|\bmoved\b|\brelocat/i.test(q),
    serviceWindow: type === "service_window" && times.kind === "interval",
    noOutsideCoverage,
    documentedArrangement,
    requiresReadyBy: /\bmust be (?:ready|set up|installed|tested|finished|complete)\b|\bready by\b|\bmust finish by\b/i.test(q),
    openThroughout: /\bopen throughout\b|\bopen at all times\b|\balways open\b|\bopen all day\b|\bopen continuously\b|\bremains open throughout\b|\bopen for the whole\b/i.test(q) &&
      !/\b(?:not|never|no longer)\b[^.]{0,40}\bopen (?:throughout|at all times|all day|continuously)\b/i.test(q),
    lockedByDefault: /remains locked|kept locked|stays locked|locked at all times|locked throughout|locked by default|must remain locked|\bis locked\b[^.]*\bexcept\b/i.test(q),
    deliveryException: /except (?:during|for)[^.]*deliver|only (?:opened|unlocked) for[^.]*deliver/i.test(q),
    onlyAccess: /\b(?:only|sole)\b[^.]*\b(?:step-free|accessible) (?:entrance|route|access|entry)\b|\bno alternative\b[^.]*\b(?:entrance|route|access|entry)\b|\bonly (?:entrance|entry) with (?:step-free|accessible)\b/i.test(q),
    keyHolder: /\bkeys?\b[^.]*\b(?:held by|sits with|is with|are with)\b|\bholds? the keys?\b|\bkey holder (?:is|will be)\b/i.test(q),
    namedPersonMissing: /record the named person|name a key holder|named person[^.]*not (?:yet )?recorded|no named (?:key )?holder|named holder[^.]*not (?:yet )?(?:named|confirmed|recorded)|holder[^.]*still to be (?:named|confirmed)|key holder[^.]*to be (?:named|confirmed)/i.test(q),
    noKeyRole: /does not cover[^.]*keys?\b|\bno key role\b|key holding is a [^.]*responsibility|\bhold no keys?\b|\b(?:volunteers?|guides?|stewards?)\b[^.]*\b(?:no keys?|do not hold|does not hold|not key holders?)\b/i.test(q),
    verificationOutstanding: /not yet done|still outstanding|verification (?:is )?(?:still )?outstanding|not yet (?:verified|checked|confirmed)|still to be (?:verified|checked|confirmed)|awaiting (?:verification|inspection)|confirm[^.]*usable end to end/i.test(q),
    cannotClose: /封鎖することができません|封鎖できません|cannot be closed|must not be closed/i.test(q),
    stepFreeAccess: /step[- ]free (?:access|entrance|route|entry)|バリアフリー|車椅子[^。]*(?:入場|利用|対応)/i.test(q),
    lockedStatement: /\b(?:will be|are|is|remains?|kept|stays?) locked\b|\blocked (?:24\/7|at all times|throughout|outside)\b|doors? (?:will )?(?:be )?locked|施錠/i.test(q),
    unlockedWindow: /\bunlocked\b[^.]*\d|\d[^.]*\bunlocked\b|解錠|鍵開け/i.test(q),
    openHours: /\b(?:office|box office|campus|building|venue|hall|centre|center|library|reception)\b[^.]*\bopen\b|\bopen\b[^.]*\b(?:monday|weekday|\d)/i.test(q) && times.kind === "interval",
    hiringHours: /\b(?:hiring|hire|booking|opening|operating) (?:times|hours)\b/i.test(q) && times.kind === "interval",
    leadTimeMinutes: parseDurationMinutes(q),
  };
}

function cleanLink(value) {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 160) : null;
}
function cleanLinks(value) {
  if (Array.isArray(value)) return value.map(cleanLink).filter(Boolean).slice(0, 8);
  const one = cleanLink(value);
  return one ? [one] : [];
}

// Modality / counter-evidence markers (Issue #21, functional P0-2). A
// quote that conditions, cancels, excepts or time-scopes its own claim
// cannot carry a confirmed conflict or an evidence gap: the finding is
// capped at needs-human and the triggering marker is named. Bare "if",
// "except" and "not" are deliberately absent — conditional moves,
// delivery exceptions and prohibitions are legitimate legs of the
// checked shapes; what is capped is wording that withdraws or
// conditions the leg itself.
const MODALITY_MARKERS = [
  [/\bonly if\b/i, "only if"],
  [/\bcancelled\b|\bcanceled\b|\bcancellation\b/i, "cancelled"],
  [/\bexception (?:approved|granted|authori[sz]ed|made)\b/i, "exception approved"],
  [/\bwaiver\b|\bexemption\b/i, "waiver/exemption"],
  [/\blast year\b|\bpreviously\b|\bformerly\b|\bused to\b/i, "past scope (last year/previously)"],
  [/\bno longer\b/i, "no longer"],
  [/\bsuperseded\b|\bwithdrawn\b|\brevoked\b/i, "superseded/withdrawn"],
  [/\bsubject to\b/i, "subject to"],
  [/\bprovided that\b/i, "provided that"],
  [/\bnot unavailable\b/i, "not unavailable (double negation)"],
  [/\bbut (?:was |has been |is )?released\b|\breleased from\b/i, "released"],
  [/\bmay be admitted\b|\badmission (?:is )?(?:permitted|allowed)\b|\bpermitted to (?:enter|admit)\b/i, "admission permitted"],
];
const COUNTER_EVIDENCE_MARKERS = new Set([
  "cancelled", "exception approved", "waiver/exemption",
  "superseded/withdrawn", "admission permitted", "released",
]);
function modalityMarkersIn(text) {
  const q = String(text || "");
  return MODALITY_MARKERS.filter(([re]) => re.test(q)).map(([, label]) => label);
}
// Markers in the sentence surrounding the quote inside its document. A
// fragment quote ("open throughout the festival") cut out of "is not
// open throughout the festival" passes the substring gate; the dropped
// negation in the same sentence must still cap the claim.
function quoteContextMarkers(docText, quote) {
  const doc = String(docText || "");
  const idx = quote ? doc.indexOf(quote) : -1;
  if (idx < 0) return [];
  const before = doc.slice(0, idx);
  const sentenceStart = Math.max(
    before.lastIndexOf("."), before.lastIndexOf(";"), before.lastIndexOf("\n")
  );
  const prefix = before.slice(sentenceStart + 1);
  const markers = modalityMarkersIn(prefix);
  if (/\b(?:not|never)\b/i.test(prefix) && !/\b(?:not|never)\b/i.test(quote)) {
    markers.push("negation in the surrounding sentence (not/never)");
  }
  return [...new Set(markers)];
}

// Build the checked claim record from a proposed claim + its source text.
// Returns { ok, claim } or { ok: false, reason }.
function buildClaim(doc, proposed) {
  const gate = verifyQuote(doc.text, proposed.quote);
  if (!gate.ok) return { ok: false, reason: "quote_not_verbatim" };
  const semantics = parseClaimSemantics(proposed.type, proposed.quote);
  const claim = {
    claimId: proposed.claimId || null,
    docId: doc.docId,
    docTitle: doc.title,
    docVersion: doc.version || null,
    type: proposed.type,
    entity: proposed.entity,
    entityKey: normalizeEntity(proposed.entity),
    subject: cleanLink(proposed.subject),
    dependsOn: cleanLinks(proposed.dependsOn),
    targetEntity: cleanLink(proposed.targetEntity),
    serviceEntity: cleanLink(proposed.serviceEntity),
    quote: proposed.quote,
    quoteGate: gate.mode,
    // Identity proof and staleness anchors, computed server-side: whether
    // the entity name literally appears in the quote, modality markers
    // the quote or its sentence carries, and the hash of the document
    // text this claim was verified against (a later re-ingest of changed
    // text invalidates the claim instead of letting it confirm from a
    // quote that no longer exists).
    entityInQuote: quoteContainsEntity(proposed.quote, proposed.entity),
    contextMarkers: quoteContextMarkers(doc.text, proposed.quote),
    docTextHash: sha256Hex(String(doc.text || "")),
    times: parseTimes(proposed.quote),
    audience: parseAudience(proposed.quote),
    semantics,
    leadTimeMinutes: semantics.leadTimeMinutes,
  };
  if (proposed.type === "access_rule") claim.rule = parseAccessRule(proposed.quote);
  return { ok: true, claim };
}

// ---------------------------------------------------------------------------
// Deterministic cross-checks (scenario A fact cluster shape):
// - A public admission point/interval on an entity vs a staff_only interval
//   on the SAME entity: overlap => scheduling overlap candidate.
// - Candidate upgrades to "confirmed_conflict" only with a supporting
//   access_rule on the same entity: prohibited_until + the rule references
//   the conflicting activity (sound check) — the three-source rule.
// - Different entities never pair. Claims from non-current docs never pair.
// ---------------------------------------------------------------------------
function overlapOf(a, b) {
  // a: point or interval; b: interval. Returns [start,end] minutes or null.
  // Claims dated to different days never overlap.
  if (!datesCompatible(a, b)) return null;
  if (weekdayRelation(a, b) === "disjoint") return null;
  if (b.kind !== "interval") return null;
  if (a.kind === "point") {
    return a.at >= b.start && a.at < b.end ? [a.at, b.end] : null;
  }
  if (a.kind === "interval") {
    const s = Math.max(a.start, b.start);
    const e = Math.min(a.end, b.end);
    return s < e ? [s, e] : null;
  }
  return null;
}


// ---------------------------------------------------------------------------
// Over-unknown gate (design v0.2 §17.3 + addendum 4; threshold fixed at 20%
// by the owner, 2026-11-25; operational definition in addendum 5).
// A claim counts as UNKNOWN when it was extracted and quote-verified but
// cannot be classified from its own quote text:
//   - its submitted type is "unknown", or
//   - it declares a time-bearing type (public_promise / time_use) yet the
//     server's parse of the quote yields no time and no audience, or
//   - it declares access_rule yet no rule polarity parses from the quote.
// decision_status and other deliberately inert types are classifications,
// not unknowns. The denominator is the run's accepted claims; claims an
// extractor never submits are invisible to any server-side count — that
// limit is stated wherever the share is reported.
// ---------------------------------------------------------------------------
const UNKNOWN_THRESHOLD = 0.2;

function isUnknownClaim(c) {
  if (c.type === "unknown") return true;
  if ((c.type === "public_promise" || c.type === "time_use") && c.times && c.times.kind === "none" && (!c.audience || c.audience === "unstated") && !(c.semantics && (c.semantics.openThroughout || c.semantics.stepFreeAccess || c.semantics.cannotClose))) return true;
  if (c.type === "access_rule" && (!c.rule || !c.rule.polarity || c.rule.polarity === "other")) {
    // Polarity "other" is not a classification. It counts as classified
    // only when the quote still states a checkable access fact (only
    // step-free entrance, locked statement, key holding, ...); "the hall
    // is nice" submitted as an access_rule is unknown and cannot dilute
    // the gate (Issue #21, functional P1).
    const sem = c.semantics || {};
    const signal = sem.onlyAccess || sem.lockedByDefault || sem.lockedStatement ||
      sem.unlockedWindow || sem.stepFreeAccess || sem.keyHolder || sem.cannotClose ||
      (c.rule && (c.rule.mentionsLocked || (c.rule.activities || []).length));
    if (!signal) return true;
  }
  const s = c.semantics || {};
  if (c.type === "availability" && (!c.times || c.times.kind !== "interval" || (!s.booked && !s.available))) return true;
  if (c.type === "service_window" && !s.serviceWindow && !s.noOutsideCoverage && !s.documentedArrangement) return true;
  if (
    c.type === "dependency" &&
    !s.assumed && !s.move && !s.setupRequired && !s.verificationOutstanding && s.decisionDeadline == null &&
    !(c.dependsOn || []).length && !c.targetEntity && !c.serviceEntity
  ) return true;
  return false;
}

function applyUnknownGate(findings, claims) {
  // Denominator is checkable claims only: deliberately inert types
  // (decision_status) neither dilute nor inflate the unknown share.
  const checkable = claims.filter((c) => c.type !== "decision_status");
  const totalClaims = checkable.length;
  const unknownClaims = checkable.filter(isUnknownClaim).length;
  const unknownShare = totalClaims > 0 ? unknownClaims / totalClaims : 0;
  const gateFired = totalClaims > 0 && unknownShare > UNKNOWN_THRESHOLD;
  const gated = gateFired
    ? findings.map((f) =>
        f.type === "confirmed_conflict"
          ? { ...f, type: "unconfirmed_overlap", downgradeReason: "unknown_share_above_threshold" }
          : f
      )
    : findings;
  return { findings: gated, totalClaims, unknownClaims, unknownShare, gateFired };
}

function entityKeyOf(c) {
  return normalizeEntity(c.entity) || c.entityKey || "";
}
function claimSemantics(c) {
  return c.semantics || parseClaimSemantics(c.type, c.quote);
}
function uniqueIds(ids) {
  return [...new Set(ids.filter(Boolean))];
}
function intervalText(times) {
  return times && times.kind === "interval" ? `${fmtTime(times.start)}–${fmtTime(times.end)}` : null;
}
function overlapText(ov, a, b) {
  const base = `${fmtTime(ov[0])}–${fmtTime(ov[1])}`;
  const dateText = (a && a.dateText) || (b && b.dateText);
  return dateText && datesCompatible(a, b) ? `${base} on ${dateText}` : base;
}
function pointOrIntervalOverlap(a, b) {
  if (!a || !b || b.kind !== "interval") return null;
  if (!datesCompatible(a, b)) return null;
  if (weekdayRelation(a, b) === "disjoint") return null;
  if (a.kind === "point") return a.at >= b.start && a.at < b.end ? [a.at, b.end] : null;
  if (a.kind === "interval") {
    const start = Math.max(a.start, b.start);
    const end = Math.min(a.end, b.end);
    return start < end ? [start, end] : null;
  }
  return null;
}

function checkAudienceOverlaps(usable) {
  const findings = [];
  const publics = usable.filter(
    (c) => (c.type === "public_promise" || c.type === "time_use") && c.audience === "public" && c.times.kind !== "none"
  );
  const staffOnly = usable.filter(
    (c) => c.type === "time_use" && c.audience === "staff_only" && c.times.kind === "interval"
  );
  const rules = usable.filter((c) => c.type === "access_rule" && c.rule && c.rule.polarity === "prohibited_until");
  for (const pub of publics) {
    for (const staff of staffOnly) {
      const pairMatch = entityMatch(pub.entity, staff.entity);
      if (!pairMatch) continue;
      const ov = overlapOf(pub.times, staff.times);
      if (!ov) continue;
      const supporting = rules
        .map((rule) => {
          const byEntity = entityMatch(rule.entity, pub.entity);
          const byQuote = quoteContainsEntity(rule.quote, pub.entity) ? "exact" : null;
          return { rule, match: byEntity === "exact" || byQuote === "exact" ? "exact" : byEntity };
        })
        .filter((entry) => entry.match)
        // Prefer an exact rule over an alias rule so corroboration does not
        // weaken an otherwise exact three-source finding.
        .sort((a, b) => (a.match === b.match ? 0 : a.match === "exact" ? -1 : 1));
      const staffActivities = parseActivities(staff.quote);
      const ruleEntry = supporting.find(({ rule }) =>
        (rule.rule.activities || []).some((a) => staffActivities.includes(a))
      );
      const base = {
        kind: "audience_overlap",
        entity: pub.entity,
        overlap: overlapText(ov, pub.times, staff.times),
        evidence: [pub.claimId, staff.claimId],
        detail:
          `Public admission overlaps a staff-only use of ${pub.entity} ` +
          `from ${fmtTime(ov[0])} to ${fmtTime(ov[1])}.`,
        windows: {
          public: pub.times.kind === "point" ? fmtTime(pub.times.at) : intervalText(pub.times),
          staffOnly: intervalText(staff.times),
        },
      };
      if (ruleEntry && weekdayRelation(pub.times, staff.times) === "same") {
        const match = combineEntityMatches([pairMatch, ruleEntry.match]);
        findings.push(capFindingForEntityMatch({
          ...base,
          type: "confirmed_conflict",
          evidence: [pub.claimId, staff.claimId, ruleEntry.rule.claimId],
          ruleClaimId: ruleEntry.rule.claimId,
        }, match, [pub.entity, staff.entity, ruleEntry.rule.entity]));
      } else {
        findings.push(capFindingForEntityMatch(
          { ...base, type: "overlap_needs_rule", evidence: [pub.claimId, staff.claimId] },
          pairMatch,
          [pub.entity, staff.entity]
        ));
      }
    }
  }
  // Merge findings about the same entity and the same overlap window:
  // corroborating sources (e.g. a run-of-show row restating the promise)
  // strengthen the one finding instead of spawning duplicates. Exact and
  // alias findings stay separate so alias evidence cannot upgrade itself by
  // being folded into an exact finding (or drag an exact finding down).
  const merged = new Map();
  for (const f of findings) {
    const key = `${entityAliasKey(f.entity)}|${f.overlap}|${f.entityMatch || "exact"}`;
    if (!merged.has(key)) {
      merged.set(key, { ...f, evidence: [...f.evidence] });
    } else {
      const m = merged.get(key);
      for (const id of f.evidence) if (!m.evidence.includes(id)) m.evidence.push(id);
      if (f.type === "confirmed_conflict" && m.entityMatch !== "alias") {
        m.type = "confirmed_conflict";
        m.ruleClaimId = f.ruleClaimId;
      }
    }
  }
  return [...merged.values()];
}

// A scheduled use of a space inside an asserted booking of that same space
// is a confirmed conflict: both sides are stated facts. This is B-F1's
// shape, kept separate from the equipment evidence gap below.
// The extracting model does not always fill targetEntity. When it does
// not, the setup/scheduled-use quote itself usually names the space
// ("set up and tested in the Community Room before 15:30"), so resolve
// the location from the quote against the booked entities present.
function resolveLocation(claim, usable) {
  const directName = claim.targetEntity || claim.entity || "";
  const bookings = usable.filter(
    (c) => c.type === "availability" && claimSemantics(c).booked
  );
  const exact = bookings.find((b) => entityMatch(directName, b.entity) === "exact");
  if (exact) return { key: entityKeyOf(exact), entity: exact.entity, match: "exact", names: [directName, exact.entity] };
  const alias = bookings.find((b) => entityMatch(directName, b.entity) === "alias");
  if (alias) return { key: entityKeyOf(alias), entity: alias.entity, match: "alias", names: [directName, alias.entity] };
  const named = bookings.find((b) => quoteContainsEntity(claim.quote, b.entity));
  if (named) return { key: entityKeyOf(named), entity: named.entity, match: "exact", names: [named.entity] };
  const namedAlias = bookings.find((b) => quoteContainsEntity(claim.quote, entityAliasKey(b.entity)));
  if (namedAlias) {
    return { key: entityKeyOf(namedAlias), entity: namedAlias.entity, match: "alias", names: [directName, namedAlias.entity] };
  }
  return { key: normalizeEntity(directName), entity: directName, match: "exact", names: [directName] };
}

function checkBookedSpaceConflicts(usable) {
  const findings = [];
  const bookings = usable.filter(
    (c) => c.type === "availability" && claimSemantics(c).booked && c.times.kind === "interval"
  );
  const scheduled = usable.filter((c) => {
    const s = claimSemantics(c);
    return (
      ["time_use", "public_promise", "dependency"].includes(c.type) &&
      (s.scheduledStart || s.setupDeadline != null) &&
      c.times.kind !== "none"
    );
  });
  for (const use of scheduled) {
    const location = resolveLocation(use, usable);
    for (const booking of bookings) {
      const bookingMatch = entityMatch(booking.entity, location.entity);
      if (!bookingMatch) continue;
      const ov = pointOrIntervalOverlap(use.times, booking.times);
      if (!ov) continue;
      // A move claim is corroboration, not an essential leg. Only exact
      // corroboration is attached; an alias move must not downgrade (or
      // upgrade) an otherwise exact booked-space conflict.
      const move = usable.find((c) => {
        const s = claimSemantics(c);
        return (
          c.type === "dependency" && s.move &&
          (entityMatch(c.targetEntity, location.entity) === "exact" ||
            quoteContainsEntity(c.quote, location.entity))
        );
      });
      const match = combineEntityMatches([location.match, bookingMatch]);
      const weekdayScoped = weekdayRelation(use.times, booking.times) !== "same";
      findings.push(capFindingForEntityMatch({
        kind: "booked_space_conflict",
        type: weekdayScoped ? "needs_human_judgement" : "confirmed_conflict",
        entity: booking.entity,
        overlap: overlapText(ov, use.times, booking.times),
        evidence: uniqueIds([use.claimId, booking.claimId, move && move.claimId]),
        detail:
          `The scheduled use falls inside the documented booking ` +
          `${intervalText(booking.times)} for ${booking.entity}; the space first ` +
          `becomes available at ${fmtTime(booking.times.end)}.`,
        windows: {
          scheduled: use.times.kind === "point" ? fmtTime(use.times.at) : intervalText(use.times),
          booked: intervalText(booking.times),
        },
      }, match, [...location.names, booking.entity]));
    }
  }
  // The scheduled start and the setup deadline are usually two claims
  // about the same use; merge same entity + same overlap into one
  // finding with combined evidence instead of duplicate confirmeds.
  const merged = new Map();
  for (const f of findings) {
    const key = `${normalizeEntity(f.entity)}|${f.overlap}`;
    if (!merged.has(key)) merged.set(key, { ...f, evidence: [...f.evidence] });
    else {
      const m = merged.get(key);
      for (const id of f.evidence) if (!m.evidence.includes(id)) m.evidence.push(id);
    }
  }
  return [...merged.values()];
}

function resolveService(setup, usable) {
  const explicit = setup.serviceEntity || (setup.dependsOn || [])[0];
  const serviceClaims = usable.filter((c) => c.type === "service_window");
  if (explicit) {
    const exact = serviceClaims.some((c) =>
      [c.entity, c.serviceEntity].some((name) => entityMatch(explicit, name) === "exact")
    );
    const aliasClaim = serviceClaims.find((c) =>
      [c.entity, c.serviceEntity].some((name) => entityMatch(explicit, name) === "alias")
    );
    return {
      key: normalizeEntity(explicit),
      entity: explicit,
      match: !exact && aliasClaim ? "alias" : "exact",
      names: [explicit, aliasClaim && aliasClaim.entity].filter(Boolean),
    };
  }
  const quoteTokens = new Set(entityTokens(setup.quote));
  const candidates = serviceClaims
    .filter((c) => claimSemantics(c).serviceWindow)
    .map((claim) => {
      if (quoteContainsEntity(setup.quote, claim.entity)) return { claim, match: "exact" };
      const tokens = entityTokens(claim.entity).filter((t) => t.length > 2);
      const partial = tokens.length > 0 &&
        tokens.filter((t) => quoteTokens.has(t)).length >= Math.min(2, tokens.length);
      return partial ? { claim, match: "alias" } : null;
    })
    .filter(Boolean)
    .sort((a, b) => (a.match === b.match ? 0 : a.match === "exact" ? -1 : 1));
  if (candidates.length) {
    const { claim, match } = candidates[0];
    return { key: entityKeyOf(claim), entity: claim.entity, match, names: [setup.entity, claim.entity] };
  }
  return { key: entityKeyOf(setup), entity: setup.entity, match: "exact", names: [setup.entity] };
}

function serviceMatch(c, service) {
  const candidates = [c.entity, c.serviceEntity].filter(Boolean);
  let sawAlias = false;
  for (const candidate of candidates) {
    const match = entityMatch(candidate, service.entity);
    if (match === "exact") return "exact";
    if (match === "alias") sawAlias = true;
  }
  return sawAlias ? "alias" : null;
}

function bestEntityLeg(claims, matchOf) {
  return claims
    .map((claim) => ({ claim, match: matchOf(claim) }))
    .filter((entry) => entry.match)
    .sort((a, b) => (a.match === b.match ? 0 : a.match === "exact" ? -1 : 1))[0] || null;
}

// Dependency / service-window chain. The full B shape produces an
// evidence_gap, never a confirmed conflict: the plan's basis is an
// assumption and no document establishes an arrangement. A partial chain
// degrades to needs_human_judgement with the missing legs named; in
// particular, setup deadline + technician hours alone (without the room
// booking and the no-call-out fact) must not be reported as the gap.
function checkDependencyGaps(usable) {
  const findings = [];
  const setups = usable.filter((c) => claimSemantics(c).setupDeadline != null);
  for (const setup of setups) {
    const s = claimSemantics(setup);
    const deadline = s.setupDeadline;
    const location = resolveLocation(setup, usable);
    const service = resolveService(setup, usable);
    const bookingEntry = bestEntityLeg(
      usable.filter((c) =>
        c.type === "availability" && claimSemantics(c).booked &&
        c.times.kind === "interval" &&
        datesCompatible(setup.times, c.times) &&
        c.times.start < deadline && c.times.end > deadline - 1
      ),
      (c) => entityMatch(c.entity, location.entity)
    );
    const serviceWindowEntry = bestEntityLeg(
      usable.filter((c) => c.type === "service_window" && claimSemantics(c).serviceWindow),
      (c) => serviceMatch(c, service)
    );
    const noCoverageEntry = bestEntityLeg(
      usable.filter((c) => c.type === "service_window" && claimSemantics(c).noOutsideCoverage),
      (c) => serviceMatch(c, service)
    );
    const assumptionEntry = bestEntityLeg(
      usable.filter((c) => c.type === "dependency" && claimSemantics(c).assumed),
      (c) => serviceMatch(c, service) || entityMatch(c.entity, setup.entity) ||
        (/set up|setup|supplier|technician/i.test(c.quote) ? "alias" : null)
    );
    const booking = bookingEntry?.claim || null;
    const serviceWindow = serviceWindowEntry?.claim || null;
    const noCoverage = noCoverageEntry?.claim || null;
    const assumption = assumptionEntry?.claim || null;
    const decision = usable.find(
      (c) => c.type === "dependency" && claimSemantics(c).decisionDeadline != null
    );
    const documentedEntries = usable
      .filter((c) => claimSemantics(c).documentedArrangement)
      .map((claim) => ({
        claim,
        match: serviceMatch(claim, service) || entityMatch(claim.entity, service.entity) ||
          entityMatch(claim.targetEntity, location.entity),
      }))
      .filter((entry) => entry.match);
    const documentedExact = documentedEntries.find((entry) => entry.match === "exact");
    if (documentedExact) continue;
    const documentedAlias = documentedEntries.find((entry) => entry.match === "alias") || null;

    const missing = [];
    if (!booking) missing.push("room booking / availability for the setup location");
    if (!serviceWindow) missing.push("contracted service window for the equipment");
    if (!noCoverage) missing.push("whether call-out outside the service window is booked");
    if (!assumption) missing.push("the plan's stated basis for the setup arrangement");
    if (documentedAlias) {
      missing.push("confirmation that the documented arrangement under a differing entity name covers this setup");
    }
    const leadTime = setup.leadTimeMinutes ?? s.leadTimeMinutes ?? null;
    if (leadTime == null) missing.push("setup duration (lead time)");

    const evidence = uniqueIds([
      setup.claimId,
      booking && booking.claimId,
      serviceWindow && serviceWindow.claimId,
      noCoverage && noCoverage.claimId,
      assumption && assumption.claimId,
      documentedAlias && documentedAlias.claim.claimId,
      decision && decision.claimId,
    ]);
    const windows = {
      setupDeadline: `before ${fmtTime(deadline)}`,
      decisionBy: decision ? fmtTime(claimSemantics(decision).decisionDeadline) : null,
      roomBooked: booking ? intervalText(booking.times) : null,
      serviceWindow: serviceWindow ? intervalText(serviceWindow.times) : null,
      leadTimeMinutes: leadTime,
    };
    const legMatches = [
      location.match,
      service.match,
      bookingEntry?.match,
      serviceWindowEntry?.match,
      noCoverageEntry?.match,
      assumptionEntry?.match,
      documentedAlias?.match,
    ].filter(Boolean);
    const entityMatchStrength = legMatches.includes("alias") ? "alias" : "exact";
    const entityNames = [
      ...location.names,
      ...service.names,
      booking?.entity,
      serviceWindow?.entity,
      noCoverage?.entity,
      assumption?.entity,
      documentedAlias?.claim.entity,
    ].filter(Boolean);

    // A deadline inside the contracted service window is covered by that
    // window on its face; asserting "no documented arrangement covers"
    // would be fabricated. The full gap requires the deadline to fall
    // outside the window (Issue #21, functional P0-6).
    const deadlineInsideWindow = serviceWindow &&
      serviceWindow.times.start < deadline && deadline <= serviceWindow.times.end;
    if (deadlineInsideWindow) {
      missing.push(
        `whether the setup fits inside the contracted service window ${intervalText(serviceWindow.times)} before the ${fmtTime(deadline)} deadline`
      );
    }
    if (booking && serviceWindow && noCoverage && assumption && !documentedAlias && !deadlineInsideWindow) {
      const beforeBooking = decision && claimSemantics(decision).decisionDeadline < booking.times.start
        ? `The location's allocation before ${fmtTime(booking.times.start)} is undocumented; `
        : "";
      findings.push(capFindingForEntityMatch({
        kind: "dependency_evidence_gap",
        type: "evidence_gap",
        entity: serviceWindow.entity,
        overlap: `before ${fmtTime(deadline)}`,
        evidence,
        missing,
        windows,
        detail:
          `No documented arrangement covers the setup before ${fmtTime(deadline)}. ` +
          beforeBooking +
          `the location is booked ${intervalText(booking.times)}, the contracted ` +
          `service window is ${intervalText(serviceWindow.times)}, and no call-out ` +
          `outside those hours is booked. The plan's basis is an assumption` +
          (leadTime == null ? ", and the setup duration is not documented." : "."),
      }, entityMatchStrength, entityNames));
    } else if (booking || serviceWindow || noCoverage || assumption || documentedAlias) {
      findings.push(capFindingForEntityMatch({
        kind: "dependency_chain_incomplete",
        type: "needs_human_judgement",
        entity: setup.entity,
        overlap: `before ${fmtTime(deadline)}`,
        evidence,
        missing,
        windows,
        detail:
          "The dependency chain is incomplete in the extracted claims, so no " +
          "confirmed conflict or evidence gap is claimed. Missing: " + missing.join("; ") + ".",
      }, entityMatchStrength, entityNames));
    }
  }
  return findings;
}

// Access promise vs locked-by-default rule (scenario C shape): a public
// promise that an entrance is open throughout cannot hold together with a
// rule keeping it locked except during deliveries — the exception, even
// when it fires, opens the entrance only for that delivery. Confirmed
// requires the no-alternative leg; without it the chain degrades.
function checkAccessPromiseConflicts(usable) {
  const findings = [];
  const promises = usable.filter((c) => c.type === "public_promise" && claimSemantics(c).openThroughout);
  const locked = usable.filter(
    (c) => c.type === "access_rule" && (claimSemantics(c).lockedByDefault || (c.rule && c.rule.polarity === "locked_by_default"))
  );
  for (const promise of promises) {
    for (const rule of locked) {
      const pairMatch = entityMatch(promise.entity, rule.entity);
      if (!pairMatch) continue;
      const onlyAccessEntry = bestEntityLeg(
        usable.filter((c) => claimSemantics(c).onlyAccess),
        (c) => entityMatch(c.entity, promise.entity)
      );
      const onlyAccess = onlyAccessEntry?.claim || null;
      const deliveryElsewhere = usable.find(
        (c) => /deliver/i.test(c.quote) && !entityMatch(c.entity, promise.entity)
      );
      const evidence = uniqueIds([
        promise.claimId, rule.claimId,
        onlyAccess && onlyAccess.claimId,
        deliveryElsewhere && deliveryElsewhere.claimId,
      ]);
      // Wording comes from the evidence, never from a baked-in scenario:
      // the promised span is quoted from the promise itself, and a
      // delivery exception is mentioned only when the rule's own quote
      // states one.
      const promisedSpan =
        (promise.quote.match(/open throughout[^.,;]*/i) || ["open throughout"])[0].trim();
      const deliveryException =
        claimSemantics(rule).deliveryException || /except during[^.]*deliver/i.test(rule.quote);
      const ruleText = deliveryException
        ? "locked except during scheduled deliveries"
        : "kept locked by default";
      const match = combineEntityMatches([pairMatch, onlyAccessEntry?.match || "exact"]);
      const names = [promise.entity, rule.entity, onlyAccess?.entity].filter(Boolean);
      // A Saturday promise against a weekday locking rule (or any
      // weekday-scoped side) is not a proved contradiction.
      const weekdayScoped = weekdayRelation(promise.times, rule.times) !== "same";
      if (onlyAccess && weekdayScoped) {
        findings.push(capFindingForEntityMatch({
          kind: "access_promise_chain_incomplete",
          type: "needs_human_judgement",
          entity: promise.entity,
          overlap: promisedSpan,
          evidence,
          missing: ["whether the promise and the locking rule apply on the same weekdays"],
          detail:
            "An open-throughout promise and a locked-by-default rule were both extracted, " +
            "but their weekday scopes do not provably coincide, so no confirmed conflict is claimed.",
        }, match, names));
      } else if (onlyAccess) {
        findings.push(capFindingForEntityMatch({
          kind: "access_promise_conflict",
          type: "confirmed_conflict",
          entity: promise.entity,
          overlap: promisedSpan,
          evidence,
          detail:
            `${promise.entity} is promised ${promisedSpan}, but the access rule keeps it ` +
            `${ruleText}.` +
            (deliveryException
              ? ` A delivery exception opens it only for that delivery, not throughout` +
                (deliveryElsewhere ? `, and the documented deliveries are routed elsewhere.` : `.`)
              : ` Nothing in the extracted claims opens it for the promised access.`) +
            ` No alternative step-free entrance is documented.`,
          windows: { promised: promisedSpan, rule: ruleText },
        }, match, names));
      } else {
        findings.push(capFindingForEntityMatch({
          kind: "access_promise_chain_incomplete",
          type: "needs_human_judgement",
          entity: promise.entity,
          overlap: promisedSpan,
          evidence,
          missing: ["whether an alternative step-free entrance exists"],
          detail:
            "An open-throughout promise and a locked-by-default rule were both extracted, " +
            "but whether an alternative step-free entrance exists is not in the extracted " +
            "claims, so no confirmed conflict is claimed.",
        }, match, names));
      }
    }
  }
  return findings;
}

// Operability gap (scenario C second leg): the only documented way to open
// the entrance runs through a key held by an unnamed role, the naming task
// is still open, and the people directing visitors hold no keys. That is an
// evidence gap, reported separately from the promise/rule conflict.
function checkAccessOperabilityGaps(usable) {
  const findings = [];
  const keyHolders = usable.filter((c) => claimSemantics(c).keyHolder);
  const seenBase = new Set();
  const stripKey = (entity) => normalizeEntity(entity).replace(/\bkey\b/g, "").trim().replace(/\s+/g, " ");
  for (const holder of keyHolders) {
    const baseEntity = stripKey(holder.entity);
    const baseKey = entityAliasKey(baseEntity);
    if (!baseKey || seenBase.has(baseKey)) continue;
    seenBase.add(baseKey);
    const sameBaseMatch = (c) => {
      const candidate = stripKey(c.entity);
      const byEntity = entityMatch(candidate, baseEntity);
      if (byEntity) return byEntity;
      return quoteContainsEntity(c.quote, baseEntity) ? "exact" : null;
    };
    const namedMissingEntry = bestEntityLeg(
      usable.filter((c) => claimSemantics(c).namedPersonMissing),
      sameBaseMatch
    );
    const namedMissing = namedMissingEntry?.claim || null;
    // The no-key-role leg must be about this entrance's keys, not any
    // keys anywhere: a quote naming a different location (parking,
    // kitchen, office...) without naming this base does not bind. A
    // location-free statement ("volunteer duties do not cover keys")
    // still binds, as does one naming the base or its head noun.
    const headNoun = baseEntity.split(" ").filter(Boolean).pop() || "";
    const noKeyRole = usable.find((c) => {
      if (!claimSemantics(c).noKeyRole) return false;
      const q = normalizeEntity(c.quote);
      if (quoteContainsEntity(c.quote, baseEntity)) return true;
      if (headNoun && q.split(" ").includes(headNoun)) return true;
      return !/\b(?:parking|car park|kitchen|office|hall|room|gate|stage|dock|foyer|lobby|reception|library|gym|pool)\b/.test(q);
    });
    const verificationEntry = bestEntityLeg(
      usable.filter((c) => claimSemantics(c).verificationOutstanding),
      sameBaseMatch
    );
    const verification = verificationEntry?.claim || null;
    const evidence = uniqueIds([
      holder.claimId,
      namedMissing && namedMissing.claimId,
      noKeyRole && noKeyRole.claimId,
      verification && verification.claimId,
    ]);
    const missing = [];
    if (!namedMissing) missing.push("whether a named key holder is recorded");
    if (!noKeyRole) missing.push("whether the people directing visitors hold keys");
    missing.push("a documented instruction to unlock the entrance for visitor access");
    if (!verification) missing.push("on-site verification that the route is usable end to end");
    const match = [namedMissingEntry?.match, verificationEntry?.match].includes("alias") ? "alias" : "exact";
    const names = [holder.entity, namedMissing?.entity, verification?.entity].filter(Boolean);
    if (namedMissing && noKeyRole) {
      findings.push(capFindingForEntityMatch({
        kind: "access_operability_gap",
        type: "evidence_gap",
        entity: holder.entity,
        overlap: "promised access period",
        evidence,
        missing,
        detail:
          `No documented arrangement makes the promised access operable: the key is held ` +
          `by an unnamed role, the task to record a named person is still open, and the ` +
          `documented visitor-facing role holds no keys` +
          (verification ? `; the route's on-site verification is also outstanding.` : `.`),
      }, match, names));
    } else if (namedMissing || noKeyRole) {
      findings.push(capFindingForEntityMatch({
        kind: "access_operability_chain_incomplete",
        type: "needs_human_judgement",
        entity: holder.entity,
        overlap: "promised access period",
        evidence,
        missing,
        detail:
          "The key-holding chain is incomplete in the extracted claims, so no evidence " +
          "gap is claimed. Missing: " + missing.join("; ") + ".",
      }, match, names));
    }
  }
  return findings;
}

// Generic double-booking: any two interval uses of the same entity that
// overlap in time, whatever their audience — two public events in one
// hall, two bookings of one room. The documents alone rarely establish
// that shared use is impossible (it may be intended), so this NEVER
// produces a confirmed conflict: needs-human only, for a person to
// confirm whether the overlap is deliberate. Pairs already covered by a
// specific checker, identical-window restatements (corroboration, not a
// second use), and same-quote duplicates are skipped.
function checkGenericOverlaps(usable, specificFindings) {
  const coveredPairs = new Set();
  for (const f of specificFindings) {
    const ids = [...(f.evidence || [])].sort();
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) coveredPairs.add(`${ids[i]}|${ids[j]}`);
  }
  const intervals = usable.filter(
    (c) => ["time_use", "availability"].includes(c.type) && c.times && c.times.kind === "interval"
  );
  const byKey = new Map();
  for (const c of intervals) {
    const key = entityKeyOf(c);
    if (!key) continue;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(c);
  }
  const findings = [];
  for (const group of byKey.values()) {
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const a = group[i];
        const b = group[j];
        if (a.claimId === b.claimId) continue;
        if (normalizeEntity(a.quote) === normalizeEntity(b.quote)) continue;
        if (a.times.start === b.times.start && a.times.end === b.times.end) {
          // Identical window: a restatement of the same use is
          // corroboration, but two different activities booked into the
          // identical window are the classic double-booking and must
          // surface as needs-human. Shared content vocabulary (beyond
          // entity, times and function words) marks a restatement.
          const stop = new Set(["the", "a", "an", "in", "at", "to", "from", "and", "of", "for", "on", "runs", "run", "is", "are", "only", "staff", "production", "public", "opens", "open"]);
          const content = (c) => new Set(normalizeEntity(c.quote).split(" ")
            .filter((t) => t && !stop.has(t) && !/^\d+$/.test(t) &&
              !entityTokens(c.entity).includes(t)));
          const ca = content(a);
          const shared = [...content(b)].some((t) => ca.has(t));
          if (shared) continue;
        }
        const pairKey = [a.claimId, b.claimId].sort().join("|");
        if (coveredPairs.has(pairKey)) continue;
        const ov = pointOrIntervalOverlap(a.times, b.times);
        if (!ov) continue;
        findings.push({
          kind: "generic_overlap",
          type: "needs_human_judgement",
          entity: a.entity,
          overlap: overlapText(ov, a.times, b.times),
          evidence: [a.claimId, b.claimId],
          detail:
            `Two documented uses of ${a.entity} overlap ${fmtTime(ov[0])}–${fmtTime(ov[1])} ` +
            `(${intervalText(a.times)} and ${intervalText(b.times)}). The documents do not ` +
            `establish whether this shared use is intended, so no conflict is claimed; ` +
            `a human should confirm.`,
          windows: { first: intervalText(a.times), second: intervalText(b.times) },
        });
      }
    }
  }
  // Merge same entity + same overlap window, as the audience checker does.
  const merged = new Map();
  for (const f of findings) {
    const key = `${normalizeEntity(f.entity)}|${f.overlap}`;
    if (!merged.has(key)) merged.set(key, { ...f, evidence: [...f.evidence] });
    else {
      const m = merged.get(key);
      for (const id of f.evidence) if (!m.evidence.includes(id)) m.evidence.push(id);
    }
  }
  return [...merged.values()];
}

// ---------------------------------------------------------------------------
// Finding dedupe at checker output. Model claims and server-scan claims
// describe the same contradiction under name variants ("Main Hall" /
// "Main Hall The Main Hall", "east entrance key" / "entrance key" /
// an issue key), and partial-chain findings restate a gap the full chain
// already proved. One finding per shape + canonical entity + window,
// evidence unioned; the stronger verdict wins and alias evidence never
// upgrades itself by folding into an exact finding of a different shape.
// ---------------------------------------------------------------------------
function canonicalEntityKey(entity) {
  let tokens = entityAliasKey(entity).split(" ").filter(Boolean);
  // "east entrance key" / "entrance key": the key is the mechanism, not
  // a different entrance.
  if (tokens.length > 1 && tokens[tokens.length - 1] === "key") tokens.pop();
  // "main hall the main hall": a repeated name phrase is one entity.
  for (let n = Math.floor(tokens.length / 2); n >= 1; n--) {
    const head = tokens.slice(0, n).join(" ");
    const tail = tokens.slice(tokens.length - n).join(" ");
    const middle = tokens.slice(n, tokens.length - n);
    if (head === tail && middle.every((t) => ["the", "a", "an"].includes(t))) {
      tokens = tokens.slice(0, n);
      break;
    }
  }
  return tokens.join(" ");
}

function parseOverlapRange(overlap) {
  const m = String(overlap || "").match(/(\d{1,2}):(\d{2})\s*[–—-]\s*(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return [Number(m[1]) * 60 + Number(m[2]), Number(m[3]) * 60 + Number(m[4])];
}

const FINDING_STRENGTH = {
  confirmed_conflict: 0,
  evidence_gap: 1,
  unconfirmed_overlap: 2,
  overlap_needs_rule: 3,
  needs_human_judgement: 4,
};
const CHAIN_FAMILIES = [
  ["dependency_evidence_gap", "dependency_chain_incomplete"],
  ["access_promise_conflict", "access_promise_chain_incomplete"],
  ["access_operability_gap", "access_operability_chain_incomplete"],
];

function findingsAreDuplicates(a, b) {
  const rangeA = parseOverlapRange(a.overlap);
  const rangeB = parseOverlapRange(b.overlap);
  const rangesIntersect = rangeA && rangeB && rangeA[0] < rangeB[1] && rangeB[0] < rangeA[1];
  const sameWindow = a.overlap === b.overlap || rangesIntersect;
  if (!sameWindow) return false;
  const keyA = canonicalEntityKey(a.entity);
  const keyB = canonicalEntityKey(b.entity);
  const entitySame = keyA && keyB && (keyA === keyB || entityMatch(keyA, keyB));
  const evidenceA = new Set(a.evidence || []);
  const shared = (b.evidence || []).filter((id) => evidenceA.has(id)).length;
  const evidenceMostlyShared =
    shared >= 2 && shared >= Math.min(evidenceA.size, (b.evidence || []).length) / 3;
  // Same shape, same entity (or mostly the same evidence under a name
  // variant such as an issue key), same window: one finding.
  if (a.kind === b.kind && (entitySame || evidenceMostlyShared)) return true;
  // A proved chain supersedes its partial-chain restatement at the same
  // deadline/window, whatever entity name each was filed under.
  for (const [full, partial] of CHAIN_FAMILIES) {
    if ((a.kind === full && b.kind === partial) || (a.kind === partial && b.kind === full)) {
      if (entitySame || evidenceMostlyShared || a.overlap === b.overlap) return true;
    }
  }
  // Generic overlap restating a specific finding about the same entity
  // and window adds nothing.
  if ((a.kind === "generic_overlap") !== (b.kind === "generic_overlap") && entitySame) return true;
  return false;
}

function mergeFindings(a, b, claims) {
  const strength = (f) => FINDING_STRENGTH[f.type] ?? 9;
  const [strong, weak] = strength(a) <= strength(b) ? [a, b] : [b, a];
  const rangeA = parseOverlapRange(a.overlap);
  const rangeB = parseOverlapRange(b.overlap);
  let overlap = strong.overlap;
  if (rangeA && rangeB && a.kind === b.kind) {
    const start = Math.max(rangeA[0], rangeB[0]);
    const end = Math.min(rangeA[1], rangeB[1]);
    if (start < end) overlap = `${fmtTime(start)}–${fmtTime(end)}`;
  }
  // Display name: the shorter canonical name ("Main Hall", not
  // "Main Hall The Main Hall"); keep the strong finding's otherwise.
  // Display name: a service-window entity ("backup projection kit")
  // beats the room it is set up in; otherwise the shorter canonical
  // name ("Main Hall", not "Main Hall The Main Hall").
  const serviceNamed = (f) =>
    (claims || []).some(
      (c) => c.type === "service_window" && c.source === "server-scan" &&
        entityMatch(c.entity, f.entity) === "exact"
    );
  const entity =
    serviceNamed(weak) && !serviceNamed(strong)
      ? weak.entity
      : canonicalEntityKey(weak.entity).length < canonicalEntityKey(strong.entity).length &&
          entityMatch(canonicalEntityKey(weak.entity), canonicalEntityKey(strong.entity))
        ? weak.entity
        : strong.entity;
  return {
    ...weak,
    ...strong,
    downgradeReason: strong.downgradeReason || null,
    entity,
    overlap,
    evidence: uniqueIds([...(strong.evidence || []), ...(weak.evidence || [])]),
    missing: strong.missing || weak.missing,
    windows: { ...(weak.windows || {}), ...(strong.windows || {}) },
  };
}

function dedupeFindings(findings, claims) {
  const merged = [];
  for (const finding of findings) {
    const index = merged.findIndex((f) => findingsAreDuplicates(f, finding));
    if (index === -1) merged.push({ ...finding, evidence: [...(finding.evidence || [])] });
    else merged[index] = mergeFindings(merged[index], finding, claims);
  }
  return merged;
}

// Confirmed / evidence-gap proof cap (Issue #21, functional P0-1/P0-2).
// The checkers join claims on the entity label the extractor proposed;
// that label was never proved against the quote, so three sentences
// about three different halls could be labelled "Main Hall" and
// confirm. A confirmed conflict now requires every evidence leg to
// name its entity inside its own quote. Auxiliary model-proposed
// pointers (targetEntity / serviceEntity / dependsOn) never count as
// identity proof: the model can point them at any word that happens
// to be in the quote (Issue #21 comment 7810694107 bypass 1). An evidence gap is an absence claim whose legs are routinely
// anaphoric ("outside those hours"), so it requires the finding entity
// to be named in at least one evidence quote. Generic entities
// ("entrance") prove nothing either way. Modality or counter-evidence
// markers on any leg — or a same-entity counter-evidence claim elsewhere
// in the corpus ("exception approved: ...") — cap both verdicts.
// Capped findings stay visible as needs-human with the reason named;
// they are never silently dropped.
function claimNamesEntityInQuote(claim, findingEntity) {
  // Proof is the finding entity's own name in the leg's quote — not
  // the leg label and not any auxiliary pointer. (Booked-space legs
  // are labelled by kit/programme; their quotes name the room, which
  // is the finding entity.)
  const names = [findingEntity].filter(Boolean);
  return names.some((name) => {
    if (quoteContainsEntity(claim.quote, name)) return true;
    const base = normalizeEntity(name).replace(/\bkey\b/g, "").trim().replace(/\s+/g, " ");
    if (base && base !== normalizeEntity(name) && quoteContainsEntity(claim.quote, base)) return true;
    const alias = entityAliasKey(name);
    if (alias && alias !== normalizeEntity(name) && quoteContainsEntity(claim.quote, alias)) return true;
    const core = qualifiedAccessCore(alias);
    if (core && quoteContainsEntity(claim.quote, core)) return true;
    // A stuttered name ("Main Hall The Main Hall") is proved by its
    // canonical form appearing in the quote; every token of the label
    // must belong to that canonical name or be an article.
    const canonical = canonicalEntityKey(name);
    if (canonical && canonical !== normalizeEntity(name) &&
        quoteContainsEntity(claim.quote, canonical)) {
      const allowed = new Set([...canonical.split(" "), "the", "a", "an"]);
      return normalizeEntity(name).split(" ").every((t) => allowed.has(t));
    }
    return false;
  });
}
// Access-shape identity proof (live v8.19, runs rmxtw1dk38a/rmxtw8bcx27):
// the promise and only-access legs name the qualified entity
// ("east entrance"), but the locking rule is routinely stated for
// entrances generally ("entrance doors remain locked...") and the
// delivery-elsewhere corroboration leg by construction names a
// different place. Requiring every leg to name the entity therefore
// caps the true conflict. Proof for this shape: at least one leg
// names the qualified core, an only-access leg is in evidence, and
// each unnamed leg is an access/delivery statement carrying the
// head noun (or a delivery routing) with NO conflicting qualifier
// ("west entrance" / "main entrance" never joins "east entrance").
// Auxiliary pointers still prove nothing; a bare generic finding
// entity never reaches here (generic cap runs first).
function accessLegIdentityProven(finding, legs, leg) {
  if (finding.kind !== "access_promise_conflict") return false;
  const core = qualifiedAccessCore(entityAliasKey(finding.entity));
  if (!core) return false;
  if (!legs.some((l) => quoteContainsEntity(l.quote, core))) return false;
  if (!legs.some((l) => claimSemantics(l).onlyAccess)) return false;
  const head = core.split(" ")[1];
  const qualifierPattern = /\b(east|west|north|south|main|front|back|rear|side)\s+(entrance|entrances|door|doors|gate|gates)\b/gi;
  for (const text of [leg.quote, leg.entity]) {
    for (const m of String(text || "").matchAll(qualifierPattern)) {
      const named = `${m[1].toLowerCase()} ${m[2].toLowerCase().replace(/s$/, "")}`;
      if (named !== core) return false;
    }
  }
  const quoteKey = normalizeEntity(leg.quote);
  const headInQuote = new RegExp(`\\b${head}s?\\b`).test(quoteKey);
  if (leg.type === "access_rule" || leg.type === "public_promise" ||
      claimSemantics(leg).onlyAccess) return headInQuote;
  // Delivery-elsewhere corroboration: routed to another place, so it
  // cannot name this entity; it only shows the exception is spent
  // elsewhere. Conflicting qualifiers already returned false above.
  if (/deliver/i.test(leg.quote) && !entityMatch(leg.entity, finding.entity)) return true;
  return false;
}
function capUnprovenFindings(findings, usable) {
  const byId = new Map(usable.map((c) => [c.claimId, c]));
  return findings.map((finding) => {
    if (finding.type !== "confirmed_conflict" && finding.type !== "evidence_gap") return finding;
    const legs = (finding.evidence || []).map((id) => byId.get(id)).filter(Boolean);
    const reasons = [];
    const genericEntity = isGenericEntity(
      finding.entity, legs.map((leg) => leg.quote));
    if (genericEntity) {
      reasons.push(
        `the entity "${finding.entity}" is a generic noun, not a proved identity: ` +
        "a common word appearing in every quote does not prove the documents " +
        "name the same place or service"
      );
    } else if (finding.type === "confirmed_conflict") {
      const unproven = legs.filter((leg) => !claimNamesEntityInQuote(leg, finding.entity) && !accessLegIdentityProven(finding, legs, leg));
      if (unproven.length) {
        reasons.push(
          `entity identity is not proven in the quote for ${unproven.map((leg) => `"${leg.entity}"`).join(", ")}: ` +
          "the entity name does not appear in the quoted text"
        );
      }
    } else {
      const base = normalizeEntity(finding.entity).replace(/\bkey\b/g, "").trim();
      const named = legs.some((leg) =>
        quoteContainsEntity(leg.quote, finding.entity) ||
        (base && quoteContainsEntity(leg.quote, base)));
      if (!named) {
        reasons.push(
          `entity identity is not proven in any evidence quote for "${finding.entity}": ` +
          "the entity name does not appear in the quoted text"
        );
      }
    }
    const markers = [...new Set(legs.flatMap((leg) => [
      ...modalityMarkersIn(leg.quote),
      ...(leg.contextMarkers || []),
    ]))];
    if (markers.length) {
      reasons.push(`modality/counter-evidence marker(s) in the evidence: ${markers.join(", ")}`);
    }
    const evidenceIds = new Set(finding.evidence || []);
    const counter = usable.filter((claim) =>
      !evidenceIds.has(claim.claimId) &&
      (entityMatch(claim.entity, finding.entity) ||
        quoteContainsEntity(claim.quote, finding.entity)) &&
      modalityMarkersIn(claim.quote).some((m) => COUNTER_EVIDENCE_MARKERS.has(m)));
    if (counter.length) {
      const counterMarkers = [...new Set(counter.flatMap((claim) =>
        modalityMarkersIn(claim.quote).filter((m) => COUNTER_EVIDENCE_MARKERS.has(m))))];
      reasons.push(
        `counter-evidence for the same entity elsewhere in the documents: ${counterMarkers.join(", ")}`
      );
    }
    if (!reasons.length) return finding;
    return {
      ...finding,
      type: "needs_human_judgement",
      downgradeReason: genericEntity
        ? "generic_entity"
        : markers.length || counter.length
          ? "modality_or_counter_evidence"
          : "entity_not_in_quote",
      detail:
        `${finding.detail || ""} Capped at needs-human judgement: ${reasons.join("; ")}. ` +
        "No confirmed conflict or evidence gap is claimed on unproven entity identity or conditioned evidence.",
    };
  });
}

function runChecks(claims) {
  const usable = claims.filter((c) => c.docStatus === "current" || !c.docStatus);
  const specific = [
    ...checkAudienceOverlaps(usable),
    ...checkBookedSpaceConflicts(usable),
    ...checkDependencyGaps(usable),
    ...checkAccessPromiseConflicts(usable),
    ...checkAccessOperabilityGaps(usable),
  ];
  const findings = [...specific, ...checkGenericOverlaps(usable, specific)];
  const deduped = dedupeFindings(capUnprovenFindings(findings, usable), usable);
  const priority = {
    confirmed_conflict: 0,
    evidence_gap: 1,
    unconfirmed_overlap: 2,
    overlap_needs_rule: 3,
    needs_human_judgement: 4,
  };
  return deduped.sort((a, b) =>
    (priority[a.type] ?? 9) - (priority[b.type] ?? 9) ||
    normalizeEntity(a.entity).localeCompare(normalizeEntity(b.entity)) ||
    String(a.overlap).localeCompare(String(b.overlap)) ||
    String(a.kind || "").localeCompare(String(b.kind || ""))
  );
}

// ---------------------------------------------------------------------------
// Closure support (design v0.2 §9/§11): a finding's content hash binds a
// human approval to exactly the finding that was approved. SHA-256 is
// implemented here in pure JS so the core stays dependency-free and the
// same code runs in tests and in the Forge runtime.
// ---------------------------------------------------------------------------
function sha256Hex(str) {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) { bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f)); }
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const cp = 0x10000 + ((code - 0xd800) << 10) + (str.charCodeAt(++i) - 0xdc00);
      bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else { bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f)); }
  }
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(Math.floor(bitLen / Math.pow(2, i * 8)) % 256);
  const rotr = (x, n) => ((x >>> n) | (x << (32 - n))) >>> 0;
  const w = new Array(64);
  for (let block = 0; block < bytes.length; block += 64) {
    for (let t = 0; t < 16; t++) w[t] = ((bytes[block + t * 4] << 24) | (bytes[block + t * 4 + 1] << 16) | (bytes[block + t * 4 + 2] << 8) | bytes[block + t * 4 + 3]) >>> 0;
    for (let t = 16; t < 64; t++) {
      const s0 = (rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3)) >>> 0;
      const s1 = (rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10)) >>> 0;
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t++) {
      const S1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
      const ch = ((e & f) ^ (~e & g)) >>> 0;
      const temp1 = (h + S1 + ch + K[t] + w[t]) >>> 0;
      const S0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
      const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return H.map((x) => x.toString(16).padStart(8, "0")).join("");
}

// Canonical content of an evidence card: entity, overlap window, and the
// evidence set (claim id, document, document version, verbatim quote),
// sorted by claim id so ordering never changes the hash.
function findingContentHash(card) {
  const ev = [...(card.evidence || [])]
    .sort((x, y) => String(x.claimId).localeCompare(String(y.claimId)))
    .map((e) => `${e.claimId}|${e.docTitle}|${e.docVersion || ""}|${e.quote}`)
    .join("\n");
  // Type and kind are part of the approved content: a confirmed
  // conflict and a needs-human finding on identical evidence are not
  // the same approval.
  return sha256Hex(`${card.type || ""}\n${card.kind || ""}\n${card.entity}\n${card.overlap}\n${ev}`);
}

// The approval token binds not only the finding but the exact remediation
// issue text the human approved. JSON array encoding avoids delimiter
// ambiguity between project, summary and description.
function remediationIssueTextHash({ projectKey, summary, description } = {}) {
  return sha256Hex(JSON.stringify([
    String(projectKey || ""),
    String(summary || ""),
    String(description || ""),
  ]));
}

// Action logs are operational metadata only. Customer document text, claim
// JSON, verbatim quotes, issue text and approval tokens must never enter
// Forge logs. This allowlist returns identifiers needed to correlate a run
// plus counts/status; every other input is dropped by construction.
function summarizeActionPayloadForLog(payload) {
  const inputs = {
    ...(payload && typeof payload === "object" ? payload : {}),
    ...(payload?.inputs && typeof payload.inputs === "object" ? payload.inputs : {}),
  };
  const summary = {};
  for (const field of ["runId", "recheckRunId", "findingId"]) {
    const value = inputs[field];
    if (typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value)) {
      summary[field] = value;
    }
  }
  if (typeof inputs.status === "string" && /^[a-z][a-z_]{0,31}$/.test(inputs.status)) {
    summary.status = inputs.status;
  }
  const counts = {};
  if (typeof inputs.claimsJson === "string") {
    try {
      const parsed = JSON.parse(inputs.claimsJson);
      if (Array.isArray(parsed)) counts.claims = parsed.length;
    } catch {
      counts.claimsJsonInvalid = 1;
    }
  }
  for (const field of ["claims", "docIds", "pageIds", "issueKeys", "pages", "issues", "documents"]) {
    if (Array.isArray(inputs[field])) counts[field] = inputs[field].length;
  }
  if (Object.keys(counts).length) summary.counts = counts;
  return summary;
}

const CONTRADICTION_TYPES = [
  "confirmed_conflict",
  "unconfirmed_overlap",
  "overlap_needs_rule",
  "evidence_gap",
  "needs_human_judgement",
];
function parseWindowText(text) {
  const times = findTimes(text || "");
  if (/^before\b/i.test(text || "") && times.length) return { start: 0, end: times[0].minutes };
  if (times.length >= 2) {
    const a = times[0].minutes;
    const b = times[1].minutes;
    if (b < a && b + 1440 - a <= 18 * 60) return { start: a, end: b + 1440 };
    return { start: Math.min(a, b), end: Math.max(a, b) };
  }
  if (times.length === 1) return { start: times[0].minutes, end: times[0].minutes + 1 };
  return null;
}
function findingStillHolds(freshCards, card) {
  const originalWindow = parseWindowText(card.overlap);
  return (freshCards || []).some((f) => {
    if (!CONTRADICTION_TYPES.includes(f.type)) return false;
    if (normalizeEntity(f.entity) !== normalizeEntity(card.entity)) return false;
    if (card.kind && f.kind && card.kind !== f.kind) return false;
    const freshWindow = parseWindowText(f.overlap);
    if (!originalWindow || !freshWindow) return f.overlap === card.overlap;
    return freshWindow.start < originalWindow.end && originalWindow.start < freshWindow.end;
  });
}


const RECHECK_RELATED_TYPES = new Set([...CONTRADICTION_TYPES, "unknown"]);

function recheckWindowOverlaps(card, fresh) {
  const originalWindow = parseWindowText(card.overlap);
  const freshWindow = parseWindowText(fresh.overlap);
  if (!originalWindow || !freshWindow) return fresh.overlap === card.overlap;
  return freshWindow.start < originalWindow.end && originalWindow.start < freshWindow.end;
}

function missingRecheckEvidenceLegs(card, freshClaims) {
  const missing = [];
  const related = (claim) => Boolean(claimEntityMatch(claim, card.entity));
  const has = (predicate) => freshClaims.some((claim) => related(claim) && predicate(claim, claimSemantics(claim)));
  const hasAny = (predicate) => freshClaims.some((claim) => predicate(claim, claimSemantics(claim)));

  // Every document that supplied original evidence must still contribute at
  // least one accepted claim in the fresh run. Coverage accounting catches
  // wholly unextracted documents; this catches an original evidence source
  // silently dropping out of the extracted claim set.
  const evidenceDocs = [...new Set((card.evidence || []).map((e) => e.docTitle).filter(Boolean))];
  if (!evidenceDocs.length) {
    missing.push("the original finding evidence inventory");
  } else {
    const titleKey = (t) => String(t || "").toLowerCase()
      .replace(/\bv\d+\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
    for (const docTitle of evidenceDocs) {
      if (!freshClaims.some((claim) => titleKey(claim.docTitle) === titleKey(docTitle))) {
        missing.push(`accepted claims from original evidence document "${docTitle}"`);
      }
    }
  }

  switch (card.kind) {
    case "audience_overlap":
      if (!has((c) => c.audience === "public")) missing.push("the public-admission claim for the entity");
      if (!has((c) => c.audience === "staff_only")) missing.push("the staff-only use claim for the entity");
      if (card.type === "confirmed_conflict" &&
          !has((c) => c.type === "access_rule" && c.rule?.polarity === "prohibited_until")) {
        missing.push("the prohibiting access-rule claim for the entity");
      }
      break;
    case "booked_space_conflict":
      if (!hasAny((c, sem) => ["time_use", "public_promise", "dependency"].includes(c.type) &&
          (sem.scheduledStart || sem.setupDeadline != null))) {
        missing.push("the scheduled-use claim");
      }
      if (!has((c) => c.type === "availability")) missing.push("the availability/booking claim for the entity");
      break;
    case "dependency_evidence_gap":
    case "dependency_chain_incomplete": {
      const documented = hasAny((c, sem) => sem.documentedArrangement);
      if (!hasAny((c, sem) => sem.setupDeadline != null || sem.setupRequired)) {
        missing.push("the setup claim");
      }
      if (!hasAny((c) => c.type === "availability")) missing.push("the setup-location availability claim");
      if (!hasAny((c, sem) => c.type === "service_window" && sem.serviceWindow)) {
        missing.push("the contracted service-window claim");
      }
      if (!documented && !hasAny((c, sem) => c.type === "service_window" && sem.noOutsideCoverage)) {
        missing.push("the out-of-hours call-out claim or a documented arrangement");
      }
      if (!documented && !hasAny((c, sem) => c.type === "dependency" && sem.assumed)) {
        missing.push("the setup-arrangement basis claim or a documented arrangement");
      }
      break;
    }
    case "access_promise_conflict":
    case "access_promise_chain_incomplete":
      if (!has((c) => c.type === "public_promise")) missing.push("the public-promise claim for the entity");
      if (!has((c) => c.type === "access_rule")) missing.push("the access-rule claim for the entity");
      if (!has((c, sem) => sem.onlyAccess)) missing.push("the no-alternative access claim for the entity");
      break;
    case "access_operability_gap":
    case "access_operability_chain_incomplete":
      if (!hasAny((c, sem) => sem.keyHolder)) missing.push("the key-holder claim");
      if (!hasAny((c, sem) => sem.namedPersonMissing || sem.noKeyRole)) {
        missing.push("the named-holder / key-role claim");
      }
      break;
    default:
      // Unknown/legacy finding kinds cannot prove their evidence legs from
      // absence alone. The original-document check above is the minimum;
      // at least one fresh claim must still concern the entity.
      if (!freshClaims.some(related)) missing.push("any fresh claim for the entity");
      break;
  }
  return [...new Set(missing)];
}

// Recheck is intentionally stricter than "the same finding did not recur".
// Extraction variance can make a real finding disappear or degrade to a
// needs-human/unknown shape; neither is evidence that the source was fixed.
// pending_close requires complete coverage, no related finding for the
// entity in any shape, and the original evidence legs still represented in
// the fresh claim set.
function assessFindingRecheck({ freshCards, card, freshClaims, coverage, freshRunCreatedAt, originalRunCreatedAt } = {}) {
  const problems = [];
  if (!card) return { state: "needs_recheck", reasons: ["the original finding is missing"] };
  if (!Array.isArray(freshCards)) problems.push("the fresh review findings are missing");
  if (!Array.isArray(freshClaims)) problems.push("the fresh review claims are missing");
  if (!coverage) {
    problems.push("the fresh review coverage is missing");
  } else {
    if (coverage.coverageStatus && coverage.coverageStatus !== "complete") {
      problems.push("the fresh review coverage is incomplete");
    }
    if ((coverage.coverageReasons || []).length) {
      problems.push(`the fresh review coverage is incomplete (${coverage.coverageReasons.join(", ")})`);
    }
    if (coverage.unknownGateFired) problems.push("the fresh review exceeded the unknown-share threshold");
    if ((coverage.documentsWithNoClaims || []).length) {
      problems.push("the fresh review extracted no accepted claims from at least one document");
    }
    if ((coverage.failedDocuments || 0) > 0) problems.push("the fresh review has failed document reads");
  }
  // A recheck run that is not newer than the original run proves
  // nothing about the current sources.
  if (freshRunCreatedAt && originalRunCreatedAt &&
      !(Date.parse(freshRunCreatedAt) > Date.parse(originalRunCreatedAt))) {
    problems.push("the fresh review is not newer than the original review");
  }
  if (problems.length) return { state: "needs_recheck", reasons: [...new Set(problems)] };

  // Relatedness is kind + window first, entity name second: renaming
  // the entity in the fresh run ("backup projection kit" ->
  // "projection equipment") must not launder the same gap into
  // pending_close (Issue #21, functional P0-7).
  const relatedFindings = freshCards
    .map((fresh) => ({
      fresh,
      match: entityMatch(fresh.entity, card.entity),
      sameShape: Boolean(card.kind && fresh.kind && card.kind === fresh.kind &&
        recheckWindowOverlaps(card, fresh)),
    }))
    .filter(({ fresh, match, sameShape }) =>
      (match || sameShape) && RECHECK_RELATED_TYPES.has(fresh.type));
  const exactRecurrence = relatedFindings.find(({ fresh, match }) =>
    match === "exact" &&
    fresh.type === card.type &&
    (!card.kind || !fresh.kind || fresh.kind === card.kind) &&
    recheckWindowOverlaps(card, fresh)
  );
  if (exactRecurrence) {
    return {
      state: "open",
      reasons: ["the fresh review reproduces the same finding for the entity"],
      relatedFindingIds: [exactRecurrence.fresh.findingId].filter(Boolean),
    };
  }
  if (relatedFindings.length) {
    const shapes = [...new Set(relatedFindings.map(({ fresh, match, sameShape }) =>
      `${fresh.findingId || "a finding"} (${fresh.type}${match === "alias" ? ", alias entity name" : ""}${!match && sameShape ? ", same kind and window under a different entity name" : ""})`
    ))];
    return {
      state: "needs_recheck",
      reasons: [
        `the fresh review still reports a related finding for the entity: ${shapes.join(", ")}; ` +
        "a downgraded or differently shaped finding is not proof the contradiction is gone",
      ],
      relatedFindingIds: relatedFindings.map(({ fresh }) => fresh.findingId).filter(Boolean),
    };
  }

  const missingLegs = missingRecheckEvidenceLegs(card, freshClaims);
  if (missingLegs.length) {
    return {
      state: "needs_recheck",
      reasons: [
        `the fresh review does not reproduce the finding, but its evidence legs are incomplete: ${missingLegs.join("; ")}; ` +
        "extraction absence is not proof the source was fixed",
      ],
      missingLegs,
    };
  }
  return {
    state: "pending_close",
    reasons: ["complete fresh coverage, no related finding for the entity, and the original evidence legs are represented"],
  };
}

// ---------------------------------------------------------------------------
// Server-first deterministic leg scanner.
//
// Extraction reliability must not depend on the model remembering every
// leg of a chain: the legs below are the ones the checkers join on
// (service windows, call-out terms, bookings, setup deadlines, moves,
// decisions, assumptions, access promises/rules, key holding, doors and
// staff-only intervals), and each is recognisable from the sentence
// itself. The scanner is deliberately general — no scenario names — and
// conservative: a candidate is emitted only when the sentence states the
// leg, quoted as an exact slice of the document text (trimmed), so it
// passes the same verbatim quote gate as a model claim. Entities come
// from the sentence subject / table cell / object phrase, bounded in
// length, with a generic fallback; a short form ("the kit") is expanded
// to a longer name only when that longer name was already mentioned in
// the same document and the expansion is unambiguous. Anything the
// scanner cannot ground stays for the model / a human — alias joins are
// still capped at needs-human by the checkers, never upgraded here.
// ---------------------------------------------------------------------------
function segmentDocument(src) {
  const segments = [];
  const lines = src.split("\n");
  let offset = 0;
  let proseStart = null;
  let proseEnd = null;
  const splitSentences = (slice) => {
    const out = [];
    let start = 0;
    for (let i = 0; i < slice.length; i++) {
      const ch = slice[i];
      if (!".!?。".includes(ch)) continue;
      const before = slice.slice(Math.max(0, i - 12), i);
      if (/\b(?:Mr|Mrs|Ms|Dr|Co|e\.g|i\.e)$/.test(before)) continue;
      if (/\d$/.test(before) && /^\d/.test(slice.slice(i + 1))) continue;
      const rest = slice.slice(i + 1);
      if (ch !== "。" && rest && !/^\s+["'“”‘’(\[]?[A-Z0-9]/.test(rest) && !/^\s*$/.test(rest)) continue;
      const sentence = slice.slice(start, i + 1).trim();
      if (sentence) out.push(sentence);
      start = i + 1;
    }
    const tail = slice.slice(start).trim();
    if (tail) out.push(tail);
    return out;
  };
  const flushProse = () => {
    if (proseStart == null) return;
    for (const quote of splitSentences(src.slice(proseStart, proseEnd))) {
      segments.push({ quote, table: false });
    }
    proseStart = null;
    proseEnd = null;
  };
  for (const line of lines) {
    const lineStart = offset;
    offset += line.length + 1;
    const trimmed = line.trim();
    if (!trimmed) { flushProse(); continue; }
    if (/^#{1,4}\s/.test(trimmed)) { flushProse(); continue; }
    if (
      (/^(?:[01]?\d|2[0-3])[:：][0-5]\d\s+[A-Z]/.test(trimmed) && trimmed.length <= 110 && !/\.\s/.test(trimmed)) ||
      ((trimmed.includes("\t") || /\s{2,}/.test(trimmed)) &&
        trimmed.length <= 140 && !/\.\s+[A-Z]/.test(trimmed) &&
        /(?:[01]?\d|2[0-3])[:：][0-5]\d|\b(?:1[0-2]|0?[1-9])(?:[:.][0-5]\d)?\s*[ap]\.m\.?\b/i.test(trimmed))
    ) {
      flushProse();
      segments.push({ quote: trimmed, table: true });
      continue;
    }
    if (/^\|/.test(trimmed)) {
      flushProse();
      if (!/^[\s|:-]+$/.test(trimmed)) segments.push({ quote: trimmed, table: true });
      continue;
    }
    if (/^(?:[-*+]|\d+[.)])\s+/.test(trimmed)) {
      flushProse();
      for (const quote of splitSentences(trimmed)) segments.push({ quote, table: false });
      continue;
    }
    if (proseStart == null) proseStart = lineStart;
    proseEnd = lineStart + line.length;
  }
  flushProse();
  return segments;
}

function scanLegCandidates(text) {
  const src = String(text || "");
  const out = [];
  const seen = new Set();
  const registry = [];
  let lastServiceEntity = null;
  let lastContractedEntity = null;
  let lastKeyBase = null;
  let lastAccessEntity = null;

  const cleanEntity = (raw) => {
    if (!raw) return null;
    let s = collapseWs(raw)
      .replace(/^["'“”‘’(\[]+/, "")
      .replace(/["'“”‘’)\].,;:]+$/, "")
      .replace(/^(?:the|a|an|their|its|this|that)\s+/i, "")
      .replace(/^(?:so|and|but|then)\s+/i, "")
      .trim();
    if (!s || s.length > 60 || s.includes("。")) return null;
    if (s.split(/\s+/).length > 7) return null;
    if (/\d{1,2}:\d{2}/.test(s) || /[,;:]/.test(s)) return null;
    if (/^(?:it|they|he|she|we|there|this|that|outside|call-out)$/i.test(s)) return null;
    if (/\b(?:is|are|was|were|must|will|has|have|does|do|whose)\b/i.test(s)) return null;
    if (!/[\p{L}]/u.test(s)) return null;
    return s;
  };
  const register = (name) => {
    const cleaned = cleanEntity(name);
    if (cleaned && !registry.some((r) => normalizeEntity(r) === normalizeEntity(cleaned))) {
      registry.push(cleaned);
    }
    return cleaned;
  };
  // Expand a short form to a longer name already mentioned in this
  // document ("projection kit" -> the full kit name from the move
  // sentence) only when exactly one best expansion exists.
  const expand = (name) => {
    const cleaned = cleanEntity(name);
    if (!cleaned) return null;
    const tokens = entityTokens(cleaned);
    const candidates = registry.filter((r) => {
      const rt = entityTokens(r);
      return rt.length > tokens.length && tokens.every((t) => rt.includes(t));
    });
    if (!candidates.length) return cleaned;
    candidates.sort((a, b) => entityTokens(a).length - entityTokens(b).length);
    const best = candidates[0];
    const tied = candidates.filter(
      (c) => entityTokens(c).length === entityTokens(best).length &&
        normalizeEntity(c) !== normalizeEntity(best)
    );
    return tied.length ? cleaned : best;
  };
  const mentioned = (analysis) =>
    registry
      .filter((r) => quoteContainsEntity(analysis, r))
      .sort((a, b) => b.length - a.length)[0] || null;
  const trimObject = (raw) => {
    if (!raw) return null;
    const cut = collapseWs(raw).split(
      /\s+(?:using|held by|before|except|throughout|during|on festival day)\b|\s+at\s+\d|\s+by\s+(?:\d|the\b)|[,;]/i
    )[0];
    return cleanEntity(cut);
  };
  const stripActivitySuffix = (name) =>
    name ? name.replace(/\s+(?:sound ?check|rehearsal|setup|set up|cleaning|inspection|training|filming|recording)$/i, "") : name;
  const subjectEntity = (analysis) => {
    const a = analysis.replace(/^if [^,]+,\s*/i, "");
    const m = a.match(
      /^(?:the\s+)?(.+?)\s+(?:is|are|was|were|remains|stays|keeps|provides|opens|must|will|has|have|does|do|runs|starts|begins|holds|hold|sits|decides|decide|moves|move|relocates|booked|reserved|occupied)\b/i
    );
    if (m) {
      const clause = m[1].split(/[,;]/).pop();
      const cleaned = cleanEntity(stripActivitySuffix(clause));
      if (cleaned) return cleaned;
    }
    const cap = a.match(/^([A-Z][\w'’-]*(?:\s+(?:[A-Z][\w'’-]*|of|the|and|&)){0,5})\b/);
    return cap ? cleanEntity(stripActivitySuffix(cap[1])) : null;
  };
  const tableEntity = (quote) => {
    const cells = quote.split(/\||\t|\s{2,}|,/).map((c) => c.trim()).filter(Boolean);
    for (const cell of cells) {
      if (/^(?:[01]?\d|2[0-3])[:：][0-5]\d/.test(cell)) continue;
      if (/^(?:1[0-2]|0?[1-9])(?:[:.][0-5]\d)?\s*[ap]\.m\.?$/i.test(cell)) continue;
      if (/^\d+\s*(?:seats?|people|capacity)?$/i.test(cell)) continue;
      const beforeColon = cell.includes(":") ? cell.split(":")[0] : cell;
      const cleaned = cleanEntity(beforeColon);
      if (cleaned) return cleaned;
    }
    return null;
  };
  const emit = (candidate) => {
    if (!candidate || !candidate.entity || !candidate.quote) return false;
    const key = [
      candidate.type,
      normalizeEntity(candidate.entity),
      normalizeEntity(candidate.targetEntity || ""),
      normalizeEntity(candidate.serviceEntity || ""),
      normalizeEntity(candidate.quote),
    ].join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    out.push(candidate);
    return true;
  };

  for (const segment of segmentDocument(src)) {
    const quote = segment.quote;
    let analysis = collapseWs(quote)
      .replace(/^(?:[-*+]|\d+[.)])\s+/, "")
      .replace(/^>\s*/, "");
    if (!segment.table) {
      // Drop a leading "Label:" prefix (Description:, Purpose:, ...) for
      // analysis only; the quote itself stays verbatim.
      const label = analysis.match(/^([A-Za-z][\w -]{0,24}):\s+(?=["'“‘A-Z])/);
      if (label && !/\b(?:entrance|room|hall|gate|door|stage|kit|route)\b/i.test(label[1])) {
        analysis = analysis.slice(label[0].length);
      }
    }
    const sem = parseClaimSemantics("dependency", analysis);
    const times = parseTimes(analysis);
    const audience = parseAudience(analysis);
    const rule = parseAccessRule(analysis);
    const subject = segment.table ? tableEntity(quote) : subjectEntity(analysis);
    const entityOr = (...fallbacks) => {
      for (const f of fallbacks) {
        const cleaned = f && expand(f);
        if (cleaned) return cleaned;
      }
      return null;
    };
    let emittedSetup = false;
    let emittedService = false;
    let emittedMove = false;
    let emittedDoors = false;

    // --- dependency / service legs -------------------------------------
    const serviceHoursWording =
      /(?:contracted|service) hours|hours of cover|cover(?:age)?\s+(?:runs|from|between)|serviced by[^.]*\bhours\b/i.test(analysis);
    if (times.kind === "interval" && serviceHoursWording && !sem.documentedArrangement) {
      let entity = null;
      const servicedBy = analysis.match(/^(.+?)\s+is serviced by\b/i);
      const hoursOf = analysis.match(/(?:^|,\s*)(?:the\s+|their\s+)?(.+?)\s+(?:contracted|service) hours\b/i);
      if (servicedBy) entity = cleanEntity(servicedBy[1].split(/[,;]/).pop());
      if (!entity && hoursOf && !/\bwhose\b/i.test(hoursOf[1])) {
        entity = cleanEntity(hoursOf[1].split(/[,;]/).pop());
      }
      entity = entityOr(entity, subject, lastServiceEntity) || "contracted service";
      register(entity);
      lastServiceEntity = entity;
      if (/contracted hours/i.test(analysis)) lastContractedEntity = entity;
      emittedService = emit({ type: "service_window", entity, serviceEntity: entity, quote });
    }

    if (sem.noOutsideCoverage) {
      const entity =
        mentioned(analysis) ||
        (/outside (?:those|the|contracted)|contracted/i.test(analysis)
          ? lastContractedEntity || lastServiceEntity
          : lastServiceEntity || lastContractedEntity) ||
        "call-out service";
      emit({ type: "service_window", entity, serviceEntity: entity, quote });
    }

    if (sem.documentedArrangement) {
      const object = analysis.match(
        /(?:set up|setup|install|test)(?:\s+the)?\s+(.+?)(?:\s+in\s+(?:the\s+)?.+?)?(?:\s+from\s+\d|\s+before\s|\s+by\s+\d|,|;|\.|$)/i
      );
      const room = analysis.match(
        /(?:set up|setup|install|test)[^.]*?\bin\s+(?:the\s+)?(.+?)(?:\s+from\s+\d|\s+before\s|\s+by\s+\d|,|;|\.|$)/i
      );
      const personSubject = subject && /\b(?:technician|engineer|supplier|team|leader|crew)\b/i.test(subject);
      const entity =
        entityOr(object && trimObject(object[1]), mentioned(analysis), personSubject ? null : subject, lastServiceEntity) ||
        "documented arrangement";
      register(entity);
      const targetEntity = room ? register(trimObject(room[1])) : null;
      emit({
        type: "service_window",
        entity,
        serviceEntity: entity,
        ...(targetEntity ? { targetEntity } : {}),
        quote,
      });
    }

    if (
      times.kind === "interval" && sem.booked && !serviceHoursWording &&
      !sem.documentedArrangement && !sem.noOutsideCoverage
    ) {
      const entity = entityOr(subject, mentioned(analysis)) || "booked space";
      register(entity);
      emit({ type: "availability", entity, quote });
    }

    if (sem.setupDeadline != null) {
      let equipment = null;
      const clauseSubject = analysis.match(
        /(?:^|[,;]\s*(?:so\s+)?)(?:the\s+)?([^,;]+?)\s+must be (?:set up|installed|tested|ready)\b/i
      );
      const finishSubject = analysis.match(
        /(?:^|[,;]\s*(?:so\s+)?)(?:the\s+)?([^,;]+?)\s+(?:setup\s+)?must (?:finish|be finished|be complete)\b/i
      );
      const object = analysis.match(
        /(?:set up|install|test)(?:\s+the)?\s+(.+?)(?:\s+in\s+|\s+before\s|\s+by\s+\d|,|;|\.|$)/i
      );
      if (clauseSubject) equipment = cleanEntity(clauseSubject[1]);
      if (!equipment && finishSubject) {
        equipment = cleanEntity(finishSubject[1].replace(/\s+(?:setup|installation)$/i, ""));
      }
      if (!equipment && object) equipment = trimObject(object[1]);
      if (equipment && /^(?:setup|installation|it)$/i.test(equipment)) equipment = null;
      equipment = entityOr(equipment, mentioned(analysis), lastServiceEntity) || "setup equipment";
      register(equipment);
      const locationMatch =
        analysis.match(/(?:scheduled to start|starts?|begins?)\s+in\s+(?:the\s+)?(.+?)(?:\s+at\s+\d|,|;|\.|$)/i) ||
        analysis.match(/(?:set up|tested|installed|ready)[^.]*?\bin\s+(?:the\s+)?(.+?)(?:\s+before\s|\s+by\s+\d|\s+at\s+\d|,|;|\.|$)/i);
      const targetEntity = locationMatch ? register(trimObject(locationMatch[1])) : null;
      emittedSetup = emit({
        type: "dependency",
        entity: equipment,
        serviceEntity: equipment,
        ...(targetEntity ? { targetEntity } : {}),
        ...(subject && normalizeEntity(subject) !== normalizeEntity(equipment)
          ? { subject }
          : {}),
        quote,
      });
    }

    if (sem.move) {
      const dest = analysis.match(
        /\b(?:moves?|moved|relocat\w*|transfers?)\s+(?:in)?to\s+(?:the\s+)?(.+?)(?:,|\s+using\b|\s+at\s+\d|\s+before\b|;|\.|$)/i
      );
      if (dest) {
        const using = analysis.match(/\busing\s+(?:the\s+)?(.+?)(?:\s+held by\b|,|;|\.|$)/i);
        const targetEntity = register(trimObject(dest[1]));
        const serviceEntity = using ? register(trimObject(using[1])) : null;
        const entity = entityOr(subject, mentioned(analysis)) || "moved programme";
        register(entity);
        emittedMove = emit({
          type: "dependency",
          entity,
          ...(targetEntity ? { targetEntity } : {}),
          ...(serviceEntity
            ? { serviceEntity, dependsOn: [serviceEntity] }
            : {}),
          quote,
        });
      }
    }

    if (sem.decisionDeadline != null) {
      const entity = entityOr(subject) || "decision";
      emit({ type: "dependency", entity, quote });
    }

    if (sem.assumed && /(?:set up|setup|supplier|technician|engineer|arrangement|service)/i.test(analysis)) {
      const object =
        analysis.match(/\bassumes?\s+(?:that\s+)?(?:the\s+)?(.+?)\s+can be\s+(?:moved|set up|installed)\b/i) ||
        analysis.match(/\bassumption\b[^.]*?(?:the\s+)?(.+?)\s+(?:will|can) be\s+(?:set up|installed)\b/i);
      const entity =
        entityOr(object && trimObject(object[1]), mentioned(analysis), lastServiceEntity) ||
        "assumed arrangement";
      register(entity);
      emit({ type: "dependency", entity, serviceEntity: entity, quote });
    }

    // --- access legs ----------------------------------------------------
    if (sem.openThroughout) {
      const entity = entityOr(subject, mentioned(analysis), lastAccessEntity) || "entrance";
      register(entity);
      lastAccessEntity = entity;
      emit({ type: "public_promise", entity, quote });
    }

    if (sem.lockedByDefault) {
      const entity = entityOr(subject, mentioned(analysis), lastAccessEntity) || "entrance";
      register(entity);
      lastAccessEntity = entity;
      emit({ type: "access_rule", entity, quote });
    }

    if (sem.onlyAccess) {
      const entity = entityOr(subject, mentioned(analysis), lastAccessEntity) || "entrance";
      register(entity);
      lastAccessEntity = entity;
      emit({ type: "access_rule", entity, quote });
    }

    if (sem.keyHolder) {
      let base = null;
      const forMatch = analysis.match(/\bkey\s+for\s+(?:the\s+)?(.+?)(?:\s+is\b|\s+sits\b|,|;|\.|$)/i);
      const sitsMatch = analysis.match(/(?:^|[,;]\s*)(?:the\s+)?(.+?)\s+key\s+(?:sits|is held|is with)\b/i);
      const holdsMatch = analysis.match(/\bholds?\s+the\s+key\s+for\s+(?:the\s+)?(.+?)(?:,|;|\.|$)/i);
      if (forMatch) base = trimObject(forMatch[1]);
      if (!base && sitsMatch) base = cleanEntity(sitsMatch[1].split(/[,;]/).pop());
      if (!base && holdsMatch) base = trimObject(holdsMatch[1]);
      base = entityOr(base, mentioned(analysis), lastAccessEntity, lastKeyBase) || "entrance";
      register(base);
      lastKeyBase = base;
      lastAccessEntity = base;
      emit({ type: "assignment", entity: `${base} key`, quote });
    }

    if (sem.namedPersonMissing) {
      const forMatch = analysis.match(/\bkey holder\s+for\s+(?:the\s+)?(.+?)(?:,|;|\.|$)/i);
      const base =
        entityOr(forMatch && trimObject(forMatch[1]), mentioned(analysis), lastKeyBase, lastAccessEntity) ||
        "entrance";
      register(base);
      lastKeyBase = base;
      emit({ type: "assignment", entity: `${base} key`, quote });
    }

    if (sem.noKeyRole) {
      const entity = entityOr(subject) || "visitor guides";
      emit({ type: "assignment", entity, quote });
    }

    if (
      sem.verificationOutstanding &&
      /(?:route|entrance|access|step-free|usable|verification|inspection)/i.test(analysis)
    ) {
      const entity =
        entityOr(subject, mentioned(analysis), lastKeyBase, lastAccessEntity) || "access route";
      register(entity);
      emit({ type: "dependency", entity, quote });
    }

    // --- real-document legs (unseen corpus 2026-12-15) ------------------
    // Service / office / technician hours stated as a plain interval with
    // weekday scope: "technicians work Monday to Friday: 08:45 - 16:45",
    // "Administration Office is open Monday to Friday, from 9:00am-5:00pm".
    if (
      times.kind === "interval" && !sem.documentedArrangement && !emittedService &&
      (sem.openHours || sem.hiringHours ||
        /\b(?:technicians?|engineers?|staff|team|office|box office|reception|security|service)\b[^.]*\b(?:work|hours|open|present|on duty)\b/i.test(analysis) ||
        /\b(?:working|business|service|office|opening|campus|security|reception) hours\b/i.test(analysis))
    ) {
      const office = analysis.match(/(?:the\s+)?([A-Z][\w'’-]*(?:\s+[A-Z][\w'’-]*)*\s+(?:Office|office))\b/);
      const entity =
        entityOr(office && office[1], subject, mentioned(analysis)) ||
        (/technician/i.test(analysis) ? "technician service" : "service hours");
      register(entity);
      lastServiceEntity = entity;
      emit({ type: "service_window", entity, serviceEntity: entity, quote });
    }

    // Hiring / opening hours as availability of the space itself.
    if (times.kind === "interval" && sem.hiringHours) {
      const entity =
        (subject && /hall|venue|room|centre|center/i.test(subject) ? entityOr(subject) : null) ||
        mentioned(analysis) || "venue";
      register(entity);
      emit({ type: "availability", entity, quote });
    }

    // Locked statements however phrased: "rooms not hired will be locked",
    // "spaces are locked 24/7", "front doors will be locked".
    if (sem.lockedStatement && !sem.lockedByDefault) {
      const lockedSubject = analysis.match(
        /(?:^|[,;]\s*)(?:the\s+)?(.+?)\s+(?:will be|are|is|remains?|stays?) locked\b/i
      );
      const entity =
        entityOr(lockedSubject && cleanEntity(lockedSubject[1].split(/[,;]/).pop()), subject, mentioned(analysis), lastAccessEntity) ||
        "doors";
      register(entity);
      lastAccessEntity = entity;
      emit({ type: "access_rule", entity, quote });
    }
    if (sem.unlockedWindow && times.kind === "interval") {
      const entity = entityOr(subject, mentioned(analysis), lastAccessEntity) || "doors";
      register(entity);
      lastAccessEntity = entity;
      emit({ type: "access_rule", entity, quote });
    }

    // Step-free promise without a clock time is still a checkable promise.
    if (sem.stepFreeAccess && !sem.onlyAccess) {
      const entity = entityOr(subject, mentioned(analysis), lastAccessEntity) || "step-free access";
      register(entity);
      lastAccessEntity = entity;
      emit({ type: "public_promise", entity, quote });
    }

    // Door opening point: "door opening times ... usually around 7.30pm".
    if (
      times.kind === "point" &&
      /door opening|doors? (?:open|opening)|gates? open/i.test(analysis) &&
      !emittedDoors
    ) {
      const entity =
        (subject && !/opening times|door opening/i.test(subject) ? entityOr(subject) : null) ||
        mentioned(analysis) || "doors";
      register(entity);
      emittedDoors = emit({ type: "public_promise", entity, quote });
    }

    // Run-sheet row: time-led table row is one scheduled use. The entity
    // is the location phrase when present, else the activity phrase.
    if (
      segment.table && !quote.startsWith("|") && quote.length <= 110 &&
      !/\.\s/.test(quote) && times.kind !== "none" && !emittedDoors &&
      !/施錠|立入禁止|開場|開演/.test(analysis)
    ) {
      const rowText = analysis.replace(/^(?:[01]?\d|2[0-3])[:：][0-5]\d\s*/, "");
      const location = rowText.match(
        /\b((?:[A-Z][\w'’-]*\s+){0,2}(?:gate|stage|tent|area|exits?|entrance|hall|room|site|points?|dock|foyer|lobby))\b/i
      );
      const activity = cleanEntity(rowText.split(/\s{2,}|\t|,/)[0].split(/\s+/).slice(0, 4).join(" "));
      const entity = entityOr(location && location[1], activity, subject) || "scheduled use";
      register(entity);
      if (audience === "public" || /gates? open|doors open|open to public/i.test(analysis)) {
        emittedDoors = emit({ type: "public_promise", entity, quote });
      } else {
        emit({ type: "time_use", entity, quote });
      }
    }

    // Japanese legs: same quote gate, entity from the noun phrase before
    // は/が/の. 開場/開演 public promise; 施錠/立入禁止 access rule;
    // 利用時間/基本時間/営業時間/サービス時間 window; 搬入・搬出 dependency.
    if (/[\u3040-\u30ff\u4e00-\u9fff]/.test(analysis)) {
      const jaSubject = (() => {
        const m = analysis.match(/^(.{2,24}?)(?:は|が|の(?:時間|間))/);
        if (!m) return null;
        const cleaned = m[1].replace(/^(?:原則|基本|本番|ご利用)/, "").trim();
        return cleaned.length >= 2 ? cleaned : null;
      })();
      const jaEntity = (...fallbacks) => {
        for (const f of fallbacks) if (f) { register(f); return f; }
        return null;
      };
      if (/開場|開演|一般入場/.test(analysis) && times.kind !== "none") {
        const entity = jaEntity(jaSubject, lastAccessEntity) || "開場";
        lastAccessEntity = entity;
        emit({ type: "public_promise", entity, quote });
      }
      if (/施錠|立入禁止|関係者以外/.test(analysis)) {
        const entrance = analysis.match(/([\u3040-\u30ff\u4e00-\u9fffA-Za-z]{2,16}(?:エントランス|入口|玄関|扉|ドア|ホール|会場))/);
        const entity = jaEntity(entrance && entrance[1], jaSubject, lastAccessEntity) || "入口";
        lastAccessEntity = entity;
        emit({ type: "access_rule", entity, quote });
      }
      if (/搬入|搬出/.test(analysis) && times.kind === "interval") {
        const entity = jaEntity(/車両/.test(analysis) ? "車両搬入" : null, jaSubject) || "搬入";
        emit({ type: "dependency", entity, serviceEntity: entity, quote });
      }
      if (
        times.kind === "interval" &&
        /(?:利用時間|基本時間|営業時間|サービス時間|開館時間|受付時間|音を出せる時間|使用時間)/.test(analysis)
      ) {
        const label = analysis.match(/(利用時間|基本時間|営業時間|サービス時間|開館時間|受付時間|音を出せる時間|使用時間)/);
        const entity = jaEntity(
          /音を出せる/.test(analysis) ? "音響" : null,
          jaSubject && !/時間$/.test(jaSubject) ? jaSubject : null,
          label && label[1]
        ) || "利用時間";
        lastServiceEntity = entity;
        emit({ type: "service_window", entity, serviceEntity: entity, quote });
      }
      if (/封鎖することができません|封鎖できません/.test(analysis)) {
        const entity = jaEntity(/本施設|施設/.test(analysis) ? "施設" : null, jaSubject, lastAccessEntity) || "施設";
        emit({ type: "public_promise", entity, quote });
      }
      if (/鍵開け|解錠/.test(analysis) && !/施錠/.test(analysis)) {
        const entity = jaEntity(jaSubject, lastAccessEntity) || "入口";
        emit({ type: "access_rule", entity, quote });
      }
    }

    // --- time-overlap legs ---------------------------------------------
    if (
      audience === "public" && times.kind !== "none" &&
      /(?:doors open|(?:admission|entry) (?:begins|starts)|opens? to\b|may enter)/i.test(analysis)
    ) {
      const entity =
        (subject && !/opening times|door opening/i.test(subject) ? entityOr(subject) : null) ||
        mentioned(analysis) || "doors";
      register(entity);
      emittedDoors = emit({ type: "public_promise", entity, quote });
    }

    if (audience === "staff_only" && times.kind === "interval") {
      const entity = entityOr(subject, mentioned(analysis)) || "staff-only use";
      register(entity);
      emit({ type: "time_use", entity, quote });
    }

    if (rule.polarity === "prohibited_until") {
      const entity = entityOr(subject, mentioned(analysis), lastAccessEntity) || "entrance";
      register(entity);
      emit({ type: "access_rule", entity, quote });
    }

    // A scheduled start in a named space, when no setup/move/doors leg
    // already carries this sentence.
    if (
      !emittedSetup && !emittedMove && !emittedDoors &&
      sem.scheduledStart && times.kind !== "none" &&
      /(?:scheduled to start|starts?|begins?)\b/i.test(analysis)
    ) {
      const locationMatch = analysis.match(
        /(?:scheduled to start|starts?|begins?)\s+in\s+(?:the\s+)?(.+?)(?:\s+at\s+\d|,|;|\.|$)/i
      );
      if (locationMatch) {
        const targetEntity = register(trimObject(locationMatch[1]));
        const entity = entityOr(subject, mentioned(analysis)) || targetEntity || "scheduled use";
        register(entity);
        emit({
          type: "time_use",
          entity,
          ...(targetEntity ? { targetEntity } : {}),
          quote,
        });
      }
    }
  }
  return out;
}

// Back-compat wrapper: the original narrow scan (contracted hours +
// call-out sentences) for callers that only want the service legs.
function scanServiceWindowCandidates(text) {
  return scanLegCandidates(text).filter((candidate) => {
    const sentence = collapseWs(candidate.quote);
    return (
      (/contracted hours/i.test(sentence) && parseTimes(sentence).kind === "interval") ||
      (/call-out/i.test(sentence) && /not (currently )?booked|separate arrangement/i.test(sentence))
    );
  });
}

// Claim staleness (Issue #21, functional P0-5): a claim verified
// against an earlier version of a document must not keep confirming
// after the document is re-ingested with changed text. A claim is stale
// when its document is gone from the run, when the document text hash
// differs from the hash recorded at build time, or when its quote no
// longer verifies against the current document text.
function partitionStaleClaims(claims, docs) {
  const byId = new Map((docs || []).map((d) => [d.docId, d]));
  const kept = [];
  const stale = [];
  for (const claim of claims || []) {
    const doc = byId.get(claim.docId);
    if (!doc || typeof doc.text !== "string") { stale.push(claim); continue; }
    if (claim.docTextHash && claim.docTextHash !== sha256Hex(doc.text)) {
      stale.push(claim);
      continue;
    }
    if (!verifyQuote(doc.text, claim.quote).ok) { stale.push(claim); continue; }
    kept.push(claim);
  }
  return { kept, stale };
}

// Server-rendered review report. The agent presents this text instead of
// paraphrasing the result, so coverage and finding labels cannot drift in
// prose (the G1 narrative-error lesson).
const FINDING_LABELS = {
  confirmed_conflict: "Confirmed conflict",
  evidence_gap: "Evidence gap",
  unconfirmed_overlap: "Unconfirmed overlap",
  overlap_needs_rule: "Overlap needing a rule",
  needs_human_judgement: "Needs human judgement",
};
// The human decision each finding kind actually calls for. Concrete
// options per kind, never a generic "choose which source changes" — and
// always ending with the same boundary: the agent does not choose.
const DECISION_TEXT = {
  audience_overlap:
    "Human decision needed: move the public admission, move or shorten the staff-only use, or record why this overlap is acceptable. The agent does not choose the fix.",
  booked_space_conflict:
    "Human decision needed: move the scheduled use outside the documented booking, renegotiate the booking, or record why this is acceptable. The agent does not choose the fix.",
  dependency_evidence_gap:
    "Human decision needed: book the missing arrangement with a named owner and window, move the deadline it feeds, or record the accepted risk. The agent does not choose the fix.",
  dependency_chain_incomplete:
    "Human decision needed: supply the missing evidence named above, or record that the chain cannot be established from the documents. The agent does not choose the fix.",
  access_promise_conflict:
    "Human decision needed: change the public promise, change the locking rule, or document an alternative step-free route. The agent does not choose the fix.",
  access_promise_chain_incomplete:
    "Human decision needed: establish whether an alternative step-free route exists, then re-run the review. The agent does not choose the fix.",
  access_operability_gap:
    "Human decision needed: name the key holder, document the unlocking instruction for the promised access, or change the promise. The agent does not choose the fix.",
  access_operability_chain_incomplete:
    "Human decision needed: supply the missing key-holding evidence named above, or record that it cannot be established from the documents. The agent does not choose the fix.",
  generic_overlap:
    "Human decision needed: confirm whether this shared use is intended, reschedule one of the uses, or record why the overlap is acceptable. The agent does not choose the fix.",
};
function decisionTextFor(finding) {
  return (
    DECISION_TEXT[finding && finding.kind] ||
    "Human decision needed: choose which source changes, or record why this is acceptable. The agent does not choose the fix."
  );
}

function buildReviewReport({ coverageStatus, coverage, failures, findings }) {
  const cov = coverage || {};
  const docs = cov.documents || [];
  const attempted = cov.totalDocumentsAttempted ?? docs.length + (failures || []).length;
  const ingested = cov.ingestedDocuments ?? docs.length;
  const list = findings || [];
  const reasons = cov.coverageReasons || [];
  // "Complete" overclaimed: extraction recall has no denominator, so a
  // finished review is checks completed over the accepted claims, never
  // a clean bill for the plan (Issue #21, functional P0-4).
  const statusWord =
    coverageStatus === "complete"
      ? "CHECKS COMPLETED over accepted claims"
      : coverageStatus === "not_run" ? "NOT RUN" : "INCOMPLETE";
  const lines = [
    `## Consistency review — ${statusWord}`,
    "",
    `Coverage: ${ingested}/${attempted} documents read; ${cov.totalClaims ?? 0} accepted claims; ` +
      `${cov.unknownClaims ?? 0} unknown (${Math.round((cov.unknownShare || 0) * 100)}%). ` +
      "Checks ran over accepted claims only; claims an extractor never submitted are not counted.",
    "Ingestion scope: Confluence page body and Jira summary/status/description only; comments, attachments, macros and sub-pages were not read.",
    `Findings: ${list.length}${list.length ? ` (${list.map((f) => f.findingId).join(", ")})` : ""}.`,
  ];
  if ((cov.nonCurrentDocuments || []).length) {
    lines.push(
      `Excluded as non-current and not checked: ${cov.nonCurrentDocuments.map((d) => d.title || d.docId).join("; ")}. ` +
      "Contradictions inside excluded documents are not covered by this review."
    );
  }
  if ((cov.staleClaimsRemoved || 0) > 0) {
    lines.push(
      `${cov.staleClaimsRemoved} claim(s) were invalidated because their source document changed after extraction; they no longer support any finding.`
    );
  }
  if (coverageStatus === "not_run") {
    lines.push("The checks have not run for this review yet, so nothing has been reviewed and no conclusion is reported. Run the checks first.");
  }
  if (reasons.includes("no_documents_ingested")) {
    lines.push("No documents were ingested, so nothing was reviewed. This is not evidence that no conflict exists.");
  } else if (reasons.includes("no_accepted_claims")) {
    lines.push("No claims were accepted, so nothing was checked. This is not evidence that no conflict exists.");
  }
  if ((cov.rejectedClaims || 0) > 0) {
    lines.push(`${cov.rejectedClaims} submitted claim(s) were rejected by the verbatim quote gate and are not covered by this review.`);
  }
  if ((cov.documentsWithNoClaims || []).length) {
    lines.push(`No accepted claims were extracted from: ${cov.documentsWithNoClaims.map((d) => d.title || d.docId).join("; ")}.`);
  }
  if ((failures || []).length) {
    lines.push(`Failed reads: ${failures.map((f) => f.detail || `${f.kind} ${f.ref}`).join("; ")}`);
  }
  if (cov.unknownGateFired) {
    lines.push("The unknown-share gate fired, so confirmed conflicts are downgraded to unconfirmed overlaps.");
  }
  lines.push("");
  if (!list.length) {
    lines.push(
      coverageStatus === "complete"
        ? "No contradiction of the kinds this engine checks was found in the named documents. This is not a statement that the plan is safe or correct."
        : "No finding is reported, but this review is incomplete. Do not treat it as evidence that no conflict exists."
    );
    return lines.join("\n");
  }
  for (const f of findings) {
    lines.push(`### ${f.findingId} — ${FINDING_LABELS[f.type] || f.type}: ${f.entity} (${f.overlap})`);
    if (f.detail) lines.push(f.detail);
    if ((f.missing || []).length) lines.push(`Missing evidence: ${f.missing.join("; ")}.`);
    lines.push("Evidence:");
    const seenEvidence = new Set();
    for (const e of f.evidence || []) {
      const key = `${e.docTitle}|${String(e.quote || "").replace(/\s+/g, " ").trim()}`;
      if (seenEvidence.has(key)) continue;
      seenEvidence.add(key);
      lines.push(`- ${e.docTitle}${e.docVersion ? ` (${e.docVersion})` : ""}`);
      lines.push(`  > ${String(e.quote || "").replace(/\s+/g, " ").trim()}`);
    }
    lines.push(decisionTextFor(f));
    lines.push("");
  }
  return lines.join("\n").trim();
}

export { chunkText, verifyQuote, parseTimes, parseDate, datesCompatible, parseAudience, parseAccessRule, parseActivities, parseClaimSemantics, parseDurationMinutes, normalizeEntity, buildClaim, runChecks, fmtTime, decodeEntities, isUnknownClaim, applyUnknownGate, UNKNOWN_THRESHOLD, sha256Hex, findingContentHash, findingStillHolds, assessFindingRecheck, remediationIssueTextHash, summarizeActionPayloadForLog, entityMatch, entityAliasKey, quoteContainsEntity, buildReviewReport, decisionTextFor, scanServiceWindowCandidates, scanLegCandidates, dedupeFindings, canonicalEntityKey, parseWeekdays, weekdayRelation, isGenericEntity, modalityMarkersIn, capUnprovenFindings, partitionStaleClaims };
