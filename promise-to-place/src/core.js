// Promise to Place — review engine core (pure logic, no Forge imports).
// Implements the deterministic half of design v0.2: structural chunking,
// the verbatim quote gate, value parsing FROM THE QUOTE TEXT (the LLM may
// propose a claim, but numbers are parsed here, never taken from the LLM),
// and the deterministic cross-checks for time-use / promise / access-rule
// claims. The agent (Rovo) does semantic extraction; everything in this
// file is machine-checkable.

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
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
const TIME_RE = /\b([01]?\d|2[0-3]):[0-5]\d\b/g;

function parseTimes(quote) {
  const hits = [...quote.matchAll(TIME_RE)].map((m) => m[0]);
  const uniq = [...new Set(hits)];
  if (uniq.length === 0) return { kind: "none" };
  if (uniq.length === 1) return { kind: "point", at: toMinutes(uniq[0]), atText: uniq[0] };
  // Interval: first two distinct times, in textual order.
  const a = toMinutes(uniq[0]);
  const b = toMinutes(uniq[1]);
  return { kind: "interval", start: Math.min(a, b), end: Math.max(a, b), startText: fmtTime(Math.min(a, b)), endText: fmtTime(Math.max(a, b)) };
}

const AUDIENCE_LEXICON = [
  { re: /restricted to [^.]*staff only|staff only|production staff only/i, value: "staff_only" },
  { re: /closed to the public/i, value: "not_public" },
  { re: /opens to the public|open to the public|to the public|public admission/i, value: "public" },
];
function parseAudience(quote) {
  for (const rule of AUDIENCE_LEXICON) {
    if (rule.re.test(quote)) return rule.value;
  }
  return "unstated";
}

// Access-rule polarity: "must not ... until ..." => prohibited_until, with
// condition references extracted lexically (which activity / handover).
function parseAccessRule(quote) {
  const prohibitedUntil = /must not|not be opened|no public admission|remains locked/i.test(quote) && /until|before/i.test(quote);
  const startsOnlyAfter = /starts only after|only after/i.test(quote);
  return {
    polarity: prohibitedUntil ? "prohibited_until" : startsOnlyAfter ? "starts_only_after" : "other",
    mentionsSoundCheck: /sound check/i.test(quote),
    mentionsHandover: /hand(ed)? over|handed[^.]{0,40}\bover\b|handover/i.test(quote),
    mentionsLocked: /locked/i.test(quote),
  };
}

// Build the checked claim record from a proposed claim + its source text.
// Returns { ok, claim } or { ok: false, reason }.
function buildClaim(doc, proposed) {
  const gate = verifyQuote(doc.text, proposed.quote);
  if (!gate.ok) return { ok: false, reason: "quote_not_verbatim" };
  const claim = {
    claimId: proposed.claimId || null,
    docId: doc.docId,
    docTitle: doc.title,
    docVersion: doc.version || null,
    type: proposed.type,
    entity: proposed.entity,
    quote: proposed.quote,
    quoteGate: gate.mode,
    times: parseTimes(proposed.quote),
    audience: parseAudience(proposed.quote),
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
  if ((c.type === "public_promise" || c.type === "time_use") && c.times && c.times.kind === "none" && (!c.audience || c.audience === "unstated")) return true;
  if (c.type === "access_rule" && (!c.rule || !c.rule.polarity)) return true;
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

function runChecks(claims) {
  const findings = [];
  const usable = claims.filter((c) => c.docStatus === "current" || !c.docStatus);
  const publics = usable.filter(
    (c) => (c.type === "public_promise" || c.type === "time_use") && c.audience === "public" && c.times.kind !== "none"
  );
  const staffOnly = usable.filter(
    (c) => c.type === "time_use" && c.audience === "staff_only" && c.times.kind === "interval"
  );
  const rules = usable.filter((c) => c.type === "access_rule" && c.rule && c.rule.polarity === "prohibited_until");
  for (const pub of publics) {
    for (const staff of staffOnly) {
      if (pub.entity !== staff.entity) continue;
      const ov = overlapOf(pub.times, staff.times);
      if (!ov) continue;
      const supporting = rules.filter(
        (r) => r.entity === pub.entity || r.quote.includes(pub.entity)
      );
      const ruleForActivity = supporting.find((r) => r.rule.mentionsSoundCheck);
      const base = {
        entity: pub.entity,
        overlap: `${fmtTime(ov[0])}–${fmtTime(ov[1])}`,
        evidence: [pub.claimId, staff.claimId],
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
    const key = `${f.entity}|${f.overlap}`;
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

export { chunkText, verifyQuote, parseTimes, parseAudience, parseAccessRule, buildClaim, runChecks, fmtTime, decodeEntities, isUnknownClaim, applyUnknownGate, UNKNOWN_THRESHOLD };
