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
const TIME_RE = /\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*([ap])\.?m\.?\b|\b([01]?\d|2[0-3]):([0-5]\d)\b/gi;

function findTimes(quote) {
  const out = [];
  for (const m of String(quote || "").matchAll(TIME_RE)) {
    let minutes;
    if (m[3]) {
      let hour = Number(m[1]) % 12;
      if (m[3].toLowerCase() === "p") hour += 12;
      minutes = hour * 60 + Number(m[2] || 0);
    } else {
      minutes = Number(m[4]) * 60 + Number(m[5]);
    }
    if (!out.some((t) => t.minutes === minutes)) out.push({ minutes, text: m[0] });
  }
  return out;
}

function parseTimes(quote) {
  const hits = findTimes(quote);
  const date = parseDate(quote);
  const dateFields = date ? { dateKey: date.dateKey, dateText: date.dateText } : {};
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
  { re: /restricted to [^.]*\b(?:staff|personnel|crew)\b|\b(?:staff|employees|crew|authorized personnel|authorised personnel) only\b/i, value: "staff_only" },
  { re: /closed to (?:the )?(?:public|attendees|guests)|not open to (?:the )?(?:public|attendees|guests)|no (?:public )?(?:access|admission)\b/i, value: "not_public" },
  { re: /opens? to (?:the )?(?:public|attendees|guests|ticket holders)|doors open|public admission|admission (?:begins|starts)|attendees may enter/i, value: "public" },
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
    /must not|shall not|may not|not be opened|cannot be opened|do not (?:open|admit)|no (?:public )?(?:admission|access)|remains (?:locked|closed)/i.test(quote) &&
    /until|before|only after/i.test(quote);
  const startsOnlyAfter = /starts only after|only after/i.test(quote);
  const lockedByDefault = /remains locked|kept locked|stays locked|locked at all times/i.test(quote);
  const activities = parseActivities(quote);
  return {
    polarity: prohibitedUntil ? "prohibited_until" : lockedByDefault ? "locked_by_default" : startsOnlyAfter ? "starts_only_after" : "other",
    activities,
    mentionsSoundCheck: activities.includes("sound check"),
    mentionsHandover: activities.includes("handover"),
    mentionsLocked: /locked/i.test(quote),
  };
}

// Entity keys are deliberately boring: case, punctuation and a trailing
// parenthetical qualifier do not create a different entity. This lets
// "Community Room (moved programme)" join to "Community Room", and
// "Backup projection kit (setup)" join to the same kit's service window,
// while keeping genuinely different services (PA systems) apart.
function normalizeEntity(entity) {
  return String(entity || "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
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
  const lower = q.toLowerCase();
  const times = parseTimes(q);
  const setupDeadline = firstTimeAfter(
    q,
    /(?:set up|setup|tested|ready|installed)[^.]{0,120}?\b(?:before|by)\s+(?:(?:1[0-2]|0?[1-9])(?::[0-5]\d)?\s*[ap]\.?m\.?|(?:[01]?\d|2[0-3]):[0-5]\d)\b/i
  );
  const decisionDeadline = firstTimeAfter(
    q,
    /(?:decides|decision|switching|switch)[^.]{0,120}?\bby\s+(?:(?:1[0-2]|0?[1-9])(?::[0-5]\d)?\s*[ap]\.?m\.?|(?:[01]?\d|2[0-3]):[0-5]\d)\b/i
  );
  const noOutsideCoverage =
    /outside those hours|outside (?:the|contracted|service) hours/i.test(q) &&
    /not currently booked|not booked|no call[- ]?out|separate arrangement only/i.test(q);
  const documentedArrangement =
    !noOutsideCoverage &&
    (/\b(?:booked|arranged|contracted)\b[^.]{0,100}\b(?:set up|setup|attend|install|test)\b/i.test(q) ||
      /\b(?:technician|engineer|supplier)\b[^.]{0,80}\b(?:booked|arranged|scheduled|contracted)\b[^.]{0,80}\b(?:set up|setup|attend|install|test)\b/i.test(q)) &&
    !/\bassume[sd]?\b/i.test(q);
  return {
    booked: /\bbooked\b|\breserved\b|\boccupied\b|\bin use\b|\bunavailable\b|\bnot available\b|closed for (?:a )?private/i.test(q),
    available:
      !/\bnot available\b|\bunavailable\b/i.test(q) &&
      /\bavailable\b|\bfree\b|\bvacant\b|\bopen for (?:booking|hire)\b/i.test(q),
    scheduledStart:
      /\bscheduled to start\b|\b(?:starts?|begins?)\b[^.]{0,80}\b(?:in|at)\b|\bdoors open\b|\badmission (?:begins|starts)\b/i.test(q) && times.kind !== "none",
    setupRequired: /\bset up\b|\bsetup\b|\binstalled\b|\btested\b/i.test(q),
    setupDeadline,
    decisionDeadline,
    assumed: /\bassume[sd]?\b|\bassumption\b/i.test(q),
    move: /\bmoves?\b|\bmoved\b|\brelocat/i.test(q),
    serviceWindow: type === "service_window" && times.kind === "interval",
    noOutsideCoverage,
    documentedArrangement,
    requiresReadyBy: /\bmust be (?:ready|set up|installed|tested)\b|\bready by\b/i.test(q),
    openThroughout: /\bopen throughout\b|\bopen at all times\b|\balways open\b|\bopen all day\b/i.test(q),
    lockedByDefault: /remains locked|kept locked|stays locked|locked at all times/i.test(q),
    deliveryException: /except during[^.]*deliver/i.test(q),
    onlyAccess: /\bonly\b[^.]*\b(?:step-free|accessible) entrance\b|\bno alternative\b[^.]*\bentrance\b/i.test(q),
    keyHolder: /\bkey\b[^.]*\b(?:held by|sits with)\b/i.test(q),
    namedPersonMissing: /record the named person|name a key holder|named person[^.]*not (?:yet )?recorded/i.test(q),
    noKeyRole: /does not cover[^.]*keys?\b|\bno key role\b|key holding is a [^.]*responsibility/i.test(q),
    verificationOutstanding: /not yet done|still outstanding|confirm[^.]*usable end to end/i.test(q),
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
  if ((c.type === "public_promise" || c.type === "time_use") && c.times && c.times.kind === "none" && (!c.audience || c.audience === "unstated") && !(c.semantics && c.semantics.openThroughout)) return true;
  if (c.type === "access_rule" && (!c.rule || !c.rule.polarity)) return true;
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
  const totalClaims = claims.length;
  const unknownClaims = claims.filter(isUnknownClaim).length;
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
      if (entityKeyOf(pub) !== entityKeyOf(staff)) continue;
      const ov = overlapOf(pub.times, staff.times);
      if (!ov) continue;
      const supporting = rules.filter(
        (r) => entityKeyOf(r) === entityKeyOf(pub) || normalizeEntity(r.quote).includes(entityKeyOf(pub))
      );
      const staffActivities = parseActivities(staff.quote);
      const ruleForActivity = supporting.find((r) =>
        (r.rule.activities || []).some((a) => staffActivities.includes(a))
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
      if (ruleForActivity) {
        findings.push({
          ...base,
          type: "confirmed_conflict",
          evidence: [pub.claimId, staff.claimId, ruleForActivity.claimId],
          ruleClaimId: ruleForActivity.claimId,
        });
      } else {
        findings.push({ ...base, type: "overlap_needs_rule", evidence: [pub.claimId, staff.claimId] });
      }
    }
  }
  // Merge findings about the same entity and the same overlap window:
  // corroborating sources (e.g. a run-of-show row restating the promise)
  // strengthen the one finding instead of spawning duplicates.
  const merged = new Map();
  for (const f of findings) {
    const key = `${normalizeEntity(f.entity)}|${f.overlap}`;
    if (!merged.has(key)) {
      merged.set(key, { ...f, evidence: [...f.evidence] });
    } else {
      const m = merged.get(key);
      for (const id of f.evidence) if (!m.evidence.includes(id)) m.evidence.push(id);
      if (f.type === "confirmed_conflict") {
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
function resolveLocationKey(claim, usable) {
  const direct = normalizeEntity(claim.targetEntity || claim.entity);
  const bookings = usable.filter(
    (c) => c.type === "availability" && claimSemantics(c).booked
  );
  if (bookings.some((b) => entityKeyOf(b) === direct)) return direct;
  const quoteKey = normalizeEntity(claim.quote);
  const named = bookings.find((b) => entityKeyOf(b) && quoteKey.includes(entityKeyOf(b)));
  return named ? entityKeyOf(named) : direct;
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
    const locationKey = resolveLocationKey(use, usable);
    for (const booking of bookings) {
      if (entityKeyOf(booking) !== locationKey) continue;
      const ov = pointOrIntervalOverlap(use.times, booking.times);
      if (!ov) continue;
      const move = usable.find((c) => {
        const s = claimSemantics(c);
        return (
          c.type === "dependency" && s.move &&
          (normalizeEntity(c.targetEntity) === locationKey || normalizeEntity(c.quote).includes(locationKey))
        );
      });
      findings.push({
        kind: "booked_space_conflict",
        type: "confirmed_conflict",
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
      });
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

function serviceKeyForSetup(setup, usable) {
  const explicit = setup.serviceEntity || (setup.dependsOn || [])[0];
  if (explicit) return normalizeEntity(explicit);
  const quoteKey = normalizeEntity(setup.quote);
  const service = usable.find((c) => {
    if (c.type !== "service_window" || !claimSemantics(c).serviceWindow) return false;
    const tokens = entityKeyOf(c).split(" ").filter((t) => t.length > 2);
    return tokens.length > 0 && tokens.filter((t) => quoteKey.includes(t)).length >= Math.min(2, tokens.length);
  });
  return service ? entityKeyOf(service) : entityKeyOf(setup);
}

function sameService(c, serviceKey) {
  return entityKeyOf(c) === serviceKey || normalizeEntity(c.serviceEntity) === serviceKey;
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
    const locationKey = resolveLocationKey(setup, usable);
    const serviceKey = serviceKeyForSetup(setup, usable);
    const booking = usable.find(
      (c) =>
        c.type === "availability" && claimSemantics(c).booked &&
        entityKeyOf(c) === locationKey && c.times.kind === "interval" &&
        datesCompatible(setup.times, c.times) &&
        c.times.start < deadline && c.times.end > deadline - 1
    );
    const serviceWindow = usable.find(
      (c) => c.type === "service_window" && claimSemantics(c).serviceWindow && sameService(c, serviceKey)
    );
    const noCoverage = usable.find(
      (c) => c.type === "service_window" && claimSemantics(c).noOutsideCoverage && sameService(c, serviceKey)
    );
    const assumption = usable.find((c) => {
      const cs = claimSemantics(c);
      return c.type === "dependency" && cs.assumed &&
        (entityKeyOf(c) === serviceKey || sameService(c, serviceKey) || /set up|setup|supplier|technician/i.test(c.quote));
    });
    const decision = usable.find(
      (c) => c.type === "dependency" && claimSemantics(c).decisionDeadline != null
    );
    const documented = usable.find((c) => {
      const cs = claimSemantics(c);
      return cs.documentedArrangement &&
        (sameService(c, serviceKey) || entityKeyOf(c) === serviceKey || normalizeEntity(c.targetEntity) === locationKey);
    });
    if (documented) continue;

    const missing = [];
    if (!booking) missing.push("room booking / availability for the setup location");
    if (!serviceWindow) missing.push("contracted service window for the equipment");
    if (!noCoverage) missing.push("whether call-out outside the service window is booked");
    if (!assumption) missing.push("the plan's stated basis for the setup arrangement");
    const leadTime = setup.leadTimeMinutes ?? s.leadTimeMinutes ?? null;
    if (leadTime == null) missing.push("setup duration (lead time)");

    const evidence = uniqueIds([
      setup.claimId,
      booking && booking.claimId,
      serviceWindow && serviceWindow.claimId,
      noCoverage && noCoverage.claimId,
      assumption && assumption.claimId,
      decision && decision.claimId,
    ]);
    const windows = {
      setupDeadline: `before ${fmtTime(deadline)}`,
      decisionBy: decision ? fmtTime(claimSemantics(decision).decisionDeadline) : null,
      roomBooked: booking ? intervalText(booking.times) : null,
      serviceWindow: serviceWindow ? intervalText(serviceWindow.times) : null,
      leadTimeMinutes: leadTime,
    };

    if (booking && serviceWindow && noCoverage && assumption) {
      const beforeBooking = decision && claimSemantics(decision).decisionDeadline < booking.times.start
        ? `The location's allocation before ${fmtTime(booking.times.start)} is undocumented; `
        : "";
      findings.push({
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
      });
    } else if (booking || serviceWindow || noCoverage || assumption) {
      findings.push({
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
      });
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
      if (entityKeyOf(promise) !== entityKeyOf(rule)) continue;
      const onlyAccess = usable.find(
        (c) => claimSemantics(c).onlyAccess && entityKeyOf(c) === entityKeyOf(promise)
      );
      const deliveryElsewhere = usable.find(
        (c) => /deliver/i.test(c.quote) && entityKeyOf(c) !== entityKeyOf(promise)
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
      if (onlyAccess) {
        findings.push({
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
            ` The documents state there is no alternative step-free entrance.`,
          windows: { promised: promisedSpan, rule: ruleText },
        });
      } else {
        findings.push({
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
        });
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
  for (const holder of keyHolders) {
    const baseKey = entityKeyOf(holder).replace(/\bkey\b/g, "").trim().replace(/\s+/g, " ");
    if (seenBase.has(baseKey)) continue;
    seenBase.add(baseKey);
    const sameBase = (c) => {
      const k = entityKeyOf(c).replace(/\bkey\b/g, "").trim().replace(/\s+/g, " ");
      return k === baseKey || normalizeEntity(c.quote).includes(baseKey);
    };
    const namedMissing = usable.find((c) => claimSemantics(c).namedPersonMissing && sameBase(c));
    const noKeyRole = usable.find((c) => claimSemantics(c).noKeyRole);
    const verification = usable.find((c) => claimSemantics(c).verificationOutstanding && sameBase(c));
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
    if (namedMissing && noKeyRole) {
      findings.push({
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
      });
    } else if (namedMissing || noKeyRole) {
      findings.push({
        kind: "access_operability_chain_incomplete",
        type: "needs_human_judgement",
        entity: holder.entity,
        overlap: "promised access period",
        evidence,
        missing,
        detail:
          "The key-holding chain is incomplete in the extracted claims, so no evidence " +
          "gap is claimed. Missing: " + missing.join("; ") + ".",
      });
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
        if (a.times.start === b.times.start && a.times.end === b.times.end) continue;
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
  const seen = new Set();
  const deduped = findings.filter((f) => {
    const key = `${f.kind || f.type}|${f.type}|${normalizeEntity(f.entity)}|${f.overlap}|${[...f.evidence].sort().join(",")}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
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
  return sha256Hex(`${card.entity}\n${card.overlap}\n${ev}`);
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


// Deterministic safety net for the legs extractors most often drop:
// contracted service hours and out-of-hours call-out terms. The model
// reliably extracts the headline service hours (e.g. PA) and misses the
// technician sentence after it, which silently degrades an evidence gap
// to needs-human. Sentences are quoted verbatim and pass the same quote
// gate as model claims; nothing is inferred beyond the sentence itself.
function scanServiceWindowCandidates(text) {
  const sentences = String(text || "").replace(/\s+/g, " ").match(/[^.!?]+[.!?]/g) || [];
  const out = [];
  let lastServiceEntity = null;
  for (const raw of sentences) {
    const sentence = raw.trim();
    if (/contracted hours/i.test(sentence) && parseTimes(sentence).kind === "interval") {
      const subject = sentence.split(/\s+is serviced by\s+|\s*,?\s*whose contracted hours/i)[0]
        .replace(/^the\s+/i, "").trim();
      const entity = subject && subject.length <= 60 ? subject : "contracted service";
      lastServiceEntity = entity;
      out.push({ type: "service_window", entity, quote: sentence });
    } else if (/call-out/i.test(sentence) && /not (currently )?booked|separate arrangement/i.test(sentence)) {
      out.push({ type: "service_window", entity: lastServiceEntity || "call-out service", quote: sentence });
    }
  }
  return out;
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
  const statusWord =
    coverageStatus === "complete" ? "COMPLETE" : coverageStatus === "not_run" ? "NOT RUN" : "INCOMPLETE";
  const lines = [
    `## Consistency review — ${statusWord}`,
    "",
    `Coverage: ${ingested}/${attempted} documents read; ${cov.totalClaims ?? 0} accepted claims; ` +
      `${cov.unknownClaims ?? 0} unknown (${Math.round((cov.unknownShare || 0) * 100)}%).`,
    `Findings: ${list.length}${list.length ? ` (${list.map((f) => f.findingId).join(", ")})` : ""}.`,
  ];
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

export { chunkText, verifyQuote, parseTimes, parseDate, datesCompatible, parseAudience, parseAccessRule, parseActivities, parseClaimSemantics, parseDurationMinutes, normalizeEntity, buildClaim, runChecks, fmtTime, decodeEntities, isUnknownClaim, applyUnknownGate, UNKNOWN_THRESHOLD, sha256Hex, findingContentHash, findingStillHolds, buildReviewReport, decisionTextFor, scanServiceWindowCandidates };
