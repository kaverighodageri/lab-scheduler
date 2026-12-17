/**
 * E2 – Priority Scheduling and Validation Engine
 */

function formatItemLabel(item, subjectMap, batchMap) {
  const subject = subjectMap ? subjectMap.get(Number(item.subject_id)) : null;
  const batch = batchMap ? batchMap.get(Number(item.batch_id)) : null;
  const subjectText = item.subject_code || (subject ? subject.code : `Subject #${item.subject_id}`);
  const batchText = item.batch_name || (batch ? batch.name : `Batch #${item.batch_id}`);
  return `${subjectText} (${batchText})`;
}

/**
 * Checks whether a priority integer is valid and unique within a list of lab sessions or exams.
 */
function validateUniquePriority(itemType, priority, existingItems = [], excludeId = null) {
  const numPriority = Number(priority);
  if (!Number.isInteger(numPriority) || numPriority < 1) {
    return {
      valid: false,
      error: {
        code: 'INVALID_PRIORITY',
        message: 'Priority must be a positive integer (1 = highest)',
        details: { itemType, priority }
      }
    };
  }

  const conflict = existingItems.find((item) => {
    if (excludeId !== null && excludeId !== undefined && Number(item.id) === Number(excludeId)) {
      return false;
    }
    return item.priority !== null && item.priority !== undefined && Number(item.priority) === numPriority;
  });

  if (conflict) {
    const label = formatItemLabel(conflict);
    return {
      valid: false,
      error: {
        code: 'DUPLICATE_PRIORITY',
        message: `Priority ${numPriority} is already assigned to ${label}`,
        details: {
          itemType,
          priority: numPriority,
          conflictItemId: conflict.id,
          conflictItemLabel: label
        }
      }
    };
  }

  return { valid: true, error: null };
}

/**
 * Returns all weekday dates (YYYY-MM-DD, Monday-Friday) between startDate and endDate inclusive.
 */
function getExamWeekdays(startDate, endDate) {
  if (!startDate || !endDate) return [];

  const startMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(startDate));
  const endMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(endDate));

  if (!startMatch || !endMatch) return [];

  // Check whether a calendar date actually exists
  function isValidDate(match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);

    if (year < 1 || month < 1 || month > 12) return false;

    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

    return day >= 1 && day <= daysInMonth;
  }

  if (!isValidDate(startMatch) || !isValidDate(endMatch)) {
    return [];
  }

  const startMs = Date.UTC(
    Number(startMatch[1]),
    Number(startMatch[2]) - 1,
    Number(startMatch[3])
  );

  const endMs = Date.UTC(
    Number(endMatch[1]),
    Number(endMatch[2]) - 1,
    Number(endMatch[3])
  );

  if (endMs < startMs) return [];

  const weekdays = [];
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;

  for (let ms = startMs; ms <= endMs; ms += ONE_DAY_MS) {
    const d = new Date(ms);
    const dayOfWeek = d.getUTCDay();

    if (dayOfWeek >= 1 && dayOfWeek <= 5) {
      const yyyy = d.getUTCFullYear();
      const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
      const dd = String(d.getUTCDate()).padStart(2, '0');

      weekdays.push(`${yyyy}-${mm}-${dd}`);
    }
  }

  return weekdays;
}

/**
 * Validates every item before generation and produces the strict priority-sorted unit queue.
 */
function validateAndOrderScheduleItems(type, context) {
  const errors = [];
  const {
    items = [],
    labs = [],
    batches = [],
    subjects = [],
    facultySubjects = [],
    settings = {},
    referenceLabVersion = null
  } = context || {};

  const subjectMap = new Map(subjects.map((s) => [Number(s.id), s]));
  const batchMap = new Map(batches.map((b) => [Number(b.id), b]));

  const facultyBySubject = new Map();
  for (const fs of facultySubjects) {
    const sid = Number(fs.subject_id);
    if (!facultyBySubject.has(sid)) {
      facultyBySubject.set(sid, []);
    }
    facultyBySubject.get(sid).push(Number(fs.faculty_id));
  }

  let examDates = [];
  if (type === 'EXAM') {
    if (!referenceLabVersion) {
      errors.push({
        itemId: null,
        itemLabel: 'Lab Timetable Prerequisite',
        reason: 'Generate the lab timetable first'
      });
    }
    examDates = getExamWeekdays(settings.exam_start_date, settings.exam_end_date);
    if (examDates.length === 0) {
      errors.push({
        itemId: null,
        itemLabel: 'Exam Period',
        reason: 'Exam period dates must include at least one weekday (Monday-Friday)'
      });
    }
  }

  if (items.length === 0) {
    errors.push({
      itemId: null,
      itemLabel: type === 'LAB' ? 'Lab Sessions' : 'Practical Exams',
      reason: `No ${type === 'LAB' ? 'lab sessions' : 'practical exams'} exist to schedule`
    });
  }

  const seenPriorities = new Map();

  for (const item of items) {
    const label = formatItemLabel(item, subjectMap, batchMap);
    const subject = subjectMap.get(Number(item.subject_id));
    const batch = batchMap.get(Number(item.batch_id));

    if (!subject) {
      errors.push({
        itemId: item.id,
        itemLabel: label,
        reason: `Subject #${item.subject_id} does not exist`
      });
    }

    if (!batch) {
      errors.push({
        itemId: item.id,
        itemLabel: label,
        reason: `Batch #${item.batch_id} does not exist`
      });
    }

    if (item.priority === null || item.priority === undefined || item.priority === '') {
      errors.push({
        itemId: item.id,
        itemLabel: label,
        reason: 'Missing priority (assign a unique positive integer priority before scheduling)'
      });
    } else {
      const pNum = Number(item.priority);
      if (!Number.isInteger(pNum) || pNum < 1) {
        errors.push({
          itemId: item.id,
          itemLabel: label,
          reason: `Invalid priority "${item.priority}" (must be an integer >= 1)`
        });
      } else if (seenPriorities.has(pNum)) {
        errors.push({
          itemId: item.id,
          itemLabel: label,
          reason: `Priority ${pNum} is already assigned to ${seenPriorities.get(pNum)}`
        });
      } else {
        seenPriorities.set(pNum, label);
      }
    }

    if (type === 'LAB') {
      const spw = Number(item.sessions_per_week);
      if (!Number.isInteger(spw) || spw < 1) {
        errors.push({
          itemId: item.id,
          itemLabel: label,
          reason: 'sessions_per_week must be an integer >= 1'
        });
      }
    }

    if (subject) {
      const mappedFaculty = facultyBySubject.get(Number(subject.id)) || [];
      if (mappedFaculty.length === 0) {
        errors.push({
          itemId: item.id,
          itemLabel: label,
          reason: `No faculty mapped to subject ${subject.code}`
        });
      }
    }

    if (batch) {
      const suitableLab = labs.some((lab) => Number(lab.capacity) >= Number(batch.strength));
      if (!suitableLab) {
        errors.push({
          itemId: item.id,
          itemLabel: label,
          reason: `No lab has capacity >= batch strength (${batch.strength})`
        });
      }
    }
  }

  if (errors.length > 0) {
    return {
      valid: false,
      errors,
      queue: [],
      examDates
    };
  }

  const sortedItems = [...items].sort((a, b) => Number(a.priority) - Number(b.priority));
  const queue = [];

  for (const item of sortedItems) {
    const subject = subjectMap.get(Number(item.subject_id));
    const batch = batchMap.get(Number(item.batch_id));
    const totalUnits = type === 'LAB' ? Number(item.sessions_per_week) : 1;

    for (let unitIndex = 1; unitIndex <= totalUnits; unitIndex += 1) {
      queue.push({
        unitKey: `${type}_${item.id}_${unitIndex}`,
        itemId: Number(item.id),
        unitIndex,
        totalUnits,
        subject_id: Number(subject.id),
        subject_code: subject.code,
        subject_name: subject.name,
        batch_id: Number(batch.id),
        batch_name: batch.name,
        batch_strength: Number(batch.strength),
        priority: Number(item.priority)
      });
    }
  }

  return {
    valid: true,
    errors: [],
    queue,
    examDates
  };
}

module.exports = {
  validateUniquePriority,
  getExamWeekdays,
  validateAndOrderScheduleItems
};
