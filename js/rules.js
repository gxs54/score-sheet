// Grade presets from the Cleveland CYO 2026–27 grade-school basketball rulebook
// (pp. 6–11). Each game keeps a copy of its preset, so a later change here never
// rewrites a finished game.
//
// Slots: regulation segments are slots 1–8 (two per quarter). Overtime periods are
// slots 9, 10, … with one segment each.

export const PRESETS = {
  5: {
    grade: 5, label: '5th grade', quarterMin: 7, segment: '3:30', otMin: 2, maxOT: 1,
    threePoint: false, diff: 15,
    // ≤10 players: 3 segments by the end of Q3; 11+: 2 by the middle of Q4.
    // Both: at least one segment in each half. 7+: sit at least one segment in each half.
    participation: [
      { maxPlayers: 10, min: 3, by: 6, eachHalf: true },
      { maxPlayers: 99, min: 2, by: 7, eachHalf: true },
    ],
    sitOut: { minPlayers: 7, windows: [[1, 4], [5, 8]] },
    text: {
      quarters: '4 × 7:00, each split into 2 segments of 3:30. One 2:00 overtime; still tied after it, the game is a tie.',
      participation: '10 or fewer playing → 3 segments each by the end of Q3; 11 or more → 2 by the middle of Q4. Everyone plays at least 1 segment in each half. With 7 or more, everyone sits at least 1 segment in each half.',
      other: 'No 3-point shot. 12-foot free-throw line.',
    },
  },
  6: {
    grade: 6, label: '6th grade', quarterMin: 7, segment: '3:30', otMin: 2, maxOT: Infinity,
    threePoint: true, diff: 20,
    participation: [
      { maxPlayers: 10, min: 2, by: 6 },
      { maxPlayers: 99, min: 1, by: 6 },
    ],
    sitOut: { minPlayers: 7, windows: [[1, 8]] },
    text: {
      quarters: '4 × 7:00, each split into 2 segments of 3:30. Overtime 2:00, repeated until there is a winner.',
      participation: '10 or fewer playing → 2 segments each by the end of Q3; 11 or more → 1. With 7 or more, everyone sits at least 1 segment.',
      other: '3-point shot in effect. 15-foot free-throw line.',
    },
  },
  7: {
    grade: 7, label: '7th grade', quarterMin: 8, segment: '4:00', otMin: 2, maxOT: Infinity,
    threePoint: true, diff: 20,
    participation: [
      { maxPlayers: 10, min: 2, by: 6 },
      { maxPlayers: 99, min: 1, by: 6 },
    ],
    sitOut: null,
    text: {
      quarters: '4 × 8:00, each split into 2 segments of 4:00. Overtime 2:00, repeated until there is a winner.',
      participation: '10 or fewer playing → 2 segments each by the end of Q3; 11 or more → 1.',
      other: '3-point shot in effect. 15-foot free-throw line.',
    },
  },
};
PRESETS[8] = { ...PRESETS[7], grade: 8, label: '8th grade' };

// Shared by grades 5–8 (rulebook Section 4).
export const COMMON = {
  timeouts: { F: 3, '30': 2, perOT: 1 },
  foulOut: 5,
  bonusAt: 5,
  substitution: 'In the 1st half, players change only at segment changes, or mid-segment for injury, a technical or intentional foul, disqualification, or a 3rd foul. In the 2nd half a team gets free substitution once all its players have their minimum.',
  timeoutText: '3 full (60 s) + 2 × 30 s, unused ones carry over; +1 full timeout in each overtime.',
};

export function presetFor(grade, bonusPer = 'quarter') {
  const p = PRESETS[grade] || PRESETS[6];
  return JSON.parse(JSON.stringify({ ...p, maxOT: p.maxOT === Infinity ? 99 : p.maxOT, ...COMMON, bonusPer }));
}

// ---- slot helpers -------------------------------------------------------------
export const periodOf = s => (s <= 8 ? Math.ceil(s / 2) : 4 + (s - 8)); // 1–4, then 5 = OT1 …
export const halfOf = s => (s <= 4 ? 1 : 2);
export const isOT = s => s > 8;
export const segOf = s => (s <= 8 ? ((s - 1) % 2) + 1 : 1);
export function slotLabel(s) {
  if (s > 8) return s === 9 ? 'Overtime' : `Overtime ${s - 8}`;
  return `Q${periodOf(s)} · Seg ${segOf(s)}`;
}
export function periodLabel(p) { return p <= 4 ? `Q${p}` : p === 5 ? 'OT' : `OT${p - 4}`; }

// Which requirement applies for a given number of players at the game.
export function requirementFor(rules, nPlaying) {
  return rules.participation.find(r => nPlaying <= r.maxPlayers) || rules.participation[rules.participation.length - 1];
}

export function bySlotText(by) {
  return by === 6 ? 'the end of Q3' : by === 7 ? 'the middle of Q4' : by === 8 ? 'the end of Q4' : `segment ${by}`;
}

// NFHS permitted uniform numbers (rulebook 1-D-1-d-ii).
export const LEGAL_NUMBERS = ['0', '00', '1', '2', '3', '4', '5', '10', '11', '12', '13', '14', '15', '20', '21', '22', '23', '24', '25',
  '30', '31', '32', '33', '34', '35', '40', '41', '42', '43', '44', '45', '50', '51', '52', '53', '54', '55'];

export const jerseySort = (a, b) => (parseInt(a.n, 10) - parseInt(b.n, 10)) || (a.n.length - b.n.length) || a.n.localeCompare(b.n);
