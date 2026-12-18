/**
 * E1 – Constraint Satisfaction Engine (backtracking with forward checking & conflict reporting)
 */

const DEFAULT_TIME_LIMIT_MS = 55000;
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function getWeekdayFromIsoDate(dateStr) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr));
  if (!match) return null;
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return WEEKDAY_NAMES[dt.getUTCDay()];
}

function createReasonCounts() {
  return {
    faculty_busy: 0,
    lab_busy: 0,
    batch_busy: 0,
    capacity: 0,
    availability: 0,
    calendar_clash: 0
  };
}

/**
 * Solves a LAB or EXAM scheduling problem strictly in the E2 priority queue order.
 */
function solveSchedule(type, queue, context, options = {}) {
  const startMs = Date.now();
  const timeLimitMs = Number(options.timeLimitMs || DEFAULT_TIME_LIMIT_MS);
  const deadlineMs = startMs + timeLimitMs;

  if (!queue || queue.length === 0) {
    return {
      solved: true,
      timedOut: false,
      durationMs: Date.now() - startMs,
      entries: [],
      conflictReport: null
    };
  }

  const {
    labs = [],
    facultySubjects = [],
    timeSlots = [],
    workingDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    availability = [],
    referenceLabEntries = []
  } = context || {};

  const periods = type === 'LAB' ? workingDays : (options.examDates || []);
  const periodOrderMap = new Map(periods.map((p, idx) => [p, idx]));

  // Map subject_id -> eligible faculty_ids
  const facultyBySubject = new Map();
  for (const fs of facultySubjects) {
    const sid = Number(fs.subject_id);
    if (!facultyBySubject.has(sid)) {
      facultyBySubject.set(sid, []);
    }
    facultyBySubject.get(sid).push(Number(fs.faculty_id));
  }

  // Availability lookup set: `${faculty_id}|${period}|${slot_id}`
  const availabilitySet = new Set();
  for (const av of availability) {
    const period = type === 'LAB' ? av.day : av.exam_date;
    availabilitySet.add(`${Number(av.faculty_id)}|${period}|${Number(av.slot_id)}`);
  }

  // Exam-only reference lab timetable clash lookup sets keyed by `${weekday}|${slot_id}|${entityId}`
  const refLabBusy = new Set();
  const refFacultyBusy = new Set();
  const refBatchBusy = new Set();
  if (type === 'EXAM') {
    for (const entry of referenceLabEntries) {
      refLabBusy.add(`${entry.day}|${Number(entry.slot_id)}|${Number(entry.lab_id)}`);
      refFacultyBusy.add(`${entry.day}|${Number(entry.slot_id)}|${Number(entry.faculty_id)}`);
      refBatchBusy.add(`${entry.day}|${Number(entry.slot_id)}|${Number(entry.batch_id)}`);
    }
  }

  // Build static domain & static rejection stats per queue unit
  const unitDomains = new Array(queue.length);
  const staticRejections = new Array(queue.length);

  for (let i = 0; i < queue.length; i += 1) {
    const unit = queue[i];
    const reasons = createReasonCounts();
    const eligibleFaculty = facultyBySubject.get(unit.subject_id) || [];
    const domain = [];

    for (const period of periods) {
      const weekday = type === 'LAB' ? period : getWeekdayFromIsoDate(period);
      const periodIndex = periodOrderMap.get(period);

      for (const slot of timeSlots) {
        const slotId = Number(slot.id);

        if (type === 'EXAM' && refBatchBusy.has(`${weekday}|${slotId}|${unit.batch_id}`)) {
          reasons.calendar_clash += labs.length * eligibleFaculty.length;
          continue;
        }

        for (const lab of labs) {
          const labId = Number(lab.id);
          if (Number(lab.capacity) < unit.batch_strength) {
            reasons.capacity += eligibleFaculty.length;
            continue;
          }

          if (type === 'EXAM' && refLabBusy.has(`${weekday}|${slotId}|${labId}`)) {
            reasons.calendar_clash += eligibleFaculty.length;
            continue;
          }

          for (const facultyId of eligibleFaculty) {
            if (!availabilitySet.has(`${facultyId}|${period}|${slotId}`)) {
              reasons.availability += 1;
              continue;
            }

            if (type === 'EXAM' && refFacultyBusy.has(`${weekday}|${slotId}|${facultyId}`)) {
              reasons.calendar_clash += 1;
              continue;
            }

            domain.push({
              period,
              periodIndex,
              slot_id: slotId,
              lab_id: labId,
              faculty_id: facultyId,
              orderKey: periodIndex * 100 + slotId
            });
          }
        }
      }
    }

    unitDomains[i] = domain;
    staticRejections[i] = reasons;

    // Immediate fail-fast if any unit has an empty static domain
    if (domain.length === 0) {
      const label = `${unit.subject_code} (${unit.batch_name}, Priority ${unit.priority})`;
      return {
        solved: false,
        timedOut: false,
        durationMs: Date.now() - startMs,
        entries: [],
        conflictReport: {
          message: `No valid schedule exists: ${label} has no feasible (day/slot/lab/faculty) options`,
          unplacedItem: unit,
          reasonCounts: reasons,
          details: buildReasonDetails(label, reasons)
        }
      };
    }
  }

  // Mutable search state
  const labBusy = new Set();
  const facultyBusy = new Set();
  const batchBusy = new Set();
  const facultyLoad = new Map();
  const batchSubjectPeriodCount = new Map();
  const assignments = new Array(queue.length);

  let timedOut = false;
  let deepestFailedIdx = -1;
  let deepestDynamicReasons = createReasonCounts();

  function recordDynamicFailure(unitIdx, dynamicReasons) {
    if (unitIdx >= deepestFailedIdx) {
      deepestFailedIdx = unitIdx;
      deepestDynamicReasons = dynamicReasons;
    }
  }

  function hasFutureSupport(nextIdx) {
    for (let j = nextIdx; j < queue.length; j += 1) {
      const unit = queue[j];
      const domain = unitDomains[j];
      let hasCandidate = false;
      const dynReasons = createReasonCounts();

      for (let k = 0; k < domain.length; k += 1) {
        const c = domain[k];
        if (batchBusy.has(`${c.period}|${c.slot_id}|${unit.batch_id}`)) {
          dynReasons.batch_busy += 1;
          continue;
        }
        if (labBusy.has(`${c.period}|${c.slot_id}|${c.lab_id}`)) {
          dynReasons.lab_busy += 1;
          continue;
        }
        if (facultyBusy.has(`${c.period}|${c.slot_id}|${c.faculty_id}`)) {
          dynReasons.faculty_busy += 1;
          continue;
        }
        hasCandidate = true;
        break;
      }

      if (!hasCandidate) {
        recordDynamicFailure(j, dynReasons);
        return false;
      }
    }
    return true;
  }

  function backtrack(idx) {
    if (Date.now() >= deadlineMs) {
      timedOut = true;
      return false;
    }

    if (idx === queue.length) {
      return true;
    }

    const unit = queue[idx];
    const domain = unitDomains[idx];
    const dynReasons = createReasonCounts();

    // Symmetry breaking for identical consecutive units of the same lab session
    let minOrderKey = -1;
    if (idx > 0 && queue[idx - 1].itemId === unit.itemId && assignments[idx - 1]) {
      minOrderKey = assignments[idx - 1].orderKey + 1;
    }

    const candidates = [];
    for (let k = 0; k < domain.length; k += 1) {
      const c = domain[k];
      if (c.orderKey < minOrderKey) {
        continue;
      }
      if (batchBusy.has(`${c.period}|${c.slot_id}|${unit.batch_id}`)) {
        dynReasons.batch_busy += 1;
        continue;
      }
      if (labBusy.has(`${c.period}|${c.slot_id}|${c.lab_id}`)) {
        dynReasons.lab_busy += 1;
        continue;
      }
      if (facultyBusy.has(`${c.period}|${c.slot_id}|${c.faculty_id}`)) {
        dynReasons.faculty_busy += 1;
        continue;
      }

      // Soft preference score (never eliminates candidates, only orders them)
      const sameSubjectSameDay =
        batchSubjectPeriodCount.get(`${unit.batch_id}|${unit.subject_id}|${c.period}`) || 0;
      const load = facultyLoad.get(c.faculty_id) || 0;
      const score = sameSubjectSameDay * 1000 + load * 10 + c.periodIndex;

      candidates.push({ cand: c, score });
    }

    if (candidates.length === 0) {
      recordDynamicFailure(idx, dynReasons);
      return false;
    }

    candidates.sort((a, b) => a.score - b.score);

    for (let i = 0; i < candidates.length; i += 1) {
      if (Date.now() >= deadlineMs) {
        timedOut = true;
        return false;
      }

      const c = candidates[i].cand;
      const labKey = `${c.period}|${c.slot_id}|${c.lab_id}`;
      const facKey = `${c.period}|${c.slot_id}|${c.faculty_id}`;
      const batKey = `${c.period}|${c.slot_id}|${unit.batch_id}`;
      const bsdKey = `${unit.batch_id}|${unit.subject_id}|${c.period}`;

      labBusy.add(labKey);
      facultyBusy.add(facKey);
      batchBusy.add(batKey);
      facultyLoad.set(c.faculty_id, (facultyLoad.get(c.faculty_id) || 0) + 1);
      batchSubjectPeriodCount.set(bsdKey, (batchSubjectPeriodCount.get(bsdKey) || 0) + 1);
      assignments[idx] = c;

      if (hasFutureSupport(idx + 1) && backtrack(idx + 1)) {
        return true;
      }

      // Undo (backtrack)
      assignments[idx] = null;
      batchSubjectPeriodCount.set(bsdKey, batchSubjectPeriodCount.get(bsdKey) - 1);
      facultyLoad.set(c.faculty_id, facultyLoad.get(c.faculty_id) - 1);
      batchBusy.delete(batKey);
      facultyBusy.delete(facKey);
      labBusy.delete(labKey);

      if (timedOut) {
        return false;
      }
    }

    return false;
  }

  const solved = backtrack(0);
  const durationMs = Date.now() - startMs;

  if (timedOut) {
    const failedUnit = queue[Math.max(0, deepestFailedIdx)];
    return {
      solved: false,
      timedOut: true,
      durationMs,
      entries: [],
      conflictReport: {
        message: 'Search timed out after 55 seconds',
        unplacedItem: failedUnit,
        reasonCounts: combineReasons(
          staticRejections[Math.max(0, deepestFailedIdx)],
          deepestDynamicReasons
        ),
        details: ['Solver exceeded the 55-second hard time limit']
      }
    };
  }

  if (!solved) {
    const failIdx = Math.max(0, deepestFailedIdx);
    const failedUnit = queue[failIdx];
    const combinedReasons = combineReasons(staticRejections[failIdx], deepestDynamicReasons);
    const label = `${failedUnit.subject_code} (${failedUnit.batch_name}, Priority ${failedUnit.priority})`;

    return {
      solved: false,
      timedOut: false,
      durationMs,
      entries: [],
      conflictReport: {
        message: `Could not find a clash-free schedule. Conflict blocked ${label}`,
        unplacedItem: failedUnit,
        reasonCounts: combinedReasons,
        details: buildReasonDetails(label, combinedReasons)
      }
    };
  }

  const entries = assignments.map((c, idx) => {
    const unit = queue[idx];
    if (type === 'LAB') {
      return {
        day: c.period,
        slot_id: c.slot_id,
        lab_id: c.lab_id,
        faculty_id: c.faculty_id,
        batch_id: unit.batch_id,
        subject_id: unit.subject_id,
        priority: unit.priority
      };
    }
    return {
      exam_date: c.period,
      slot_id: c.slot_id,
      lab_id: c.lab_id,
      examiner_id: c.faculty_id,
      batch_id: unit.batch_id,
      subject_id: unit.subject_id,
      priority: unit.priority
    };
  });

  return {
    solved: true,
    timedOut: false,
    durationMs,
    entries,
    conflictReport: null
  };
}

function combineReasons(staticCounts, dynamicCounts) {
  const s = staticCounts || createReasonCounts();
  const d = dynamicCounts || createReasonCounts();
  return {
    faculty_busy: s.faculty_busy + d.faculty_busy,
    lab_busy: s.lab_busy + d.lab_busy,
    batch_busy: s.batch_busy + d.batch_busy,
    capacity: s.capacity + d.capacity,
    availability: s.availability + d.availability,
    calendar_clash: s.calendar_clash + d.calendar_clash
  };
}

function buildReasonDetails(label, counts) {
  const details = [];
  if (counts.faculty_busy > 0) details.push(`${label}: faculty busy in ${counts.faculty_busy} option(s)`);
  if (counts.lab_busy > 0) details.push(`${label}: lab busy in ${counts.lab_busy} option(s)`);
  if (counts.batch_busy > 0) details.push(`${label}: batch busy in ${counts.batch_busy} option(s)`);
  if (counts.capacity > 0) details.push(`${label}: lab capacity insufficient in ${counts.capacity} option(s)`);
  if (counts.availability > 0) details.push(`${label}: faculty unavailable in ${counts.availability} option(s)`);
  if (counts.calendar_clash > 0) details.push(`${label}: lab timetable calendar clash in ${counts.calendar_clash} option(s)`);
  if (details.length === 0) details.push(`${label}: no feasible assignment found`);
  return details;
}

module.exports = {
  solveSchedule
};
