const { getPool } = require('./db');
const masterDataQueries = require('./masterDataQueries');
const timetableQueries = require('./timetableQueries');
const { getExamWeekdays } = require('../e2/priorityEngine');

/**
 * Computes per-lab slot utilization from a stored timetable version.
 */
async function getLabUtilization(type = 'LAB', versionStatus = 'APPROVED') {
  const normalizedType = type === 'EXAM' ? 'EXAM' : 'LAB';
  const normalizedStatus = versionStatus === 'DRAFT' ? 'DRAFT' : 'APPROVED';

  const [version, labs, timeSlots, settings] = await Promise.all([
    timetableQueries.getTimetableVersion(normalizedType, normalizedStatus),
    masterDataQueries.listLabs(),
    masterDataQueries.listTimeSlots(),
    masterDataQueries.getSettings()
  ]);

  let dayCount = 5;
  if (normalizedType === 'EXAM') {
    const weekdays = getExamWeekdays(settings.exam_start_date, settings.exam_end_date);
    dayCount = weekdays.length;
  }

  const totalAvailableSlots = dayCount * timeSlots.length;
  const countsByLab = new Map();

  if (version) {
    const tableName =
      normalizedType === 'LAB' ? 'lab_timetable_entries' : 'exam_timetable_entries';
    const [rows] = await getPool().query(
      `SELECT lab_id, COUNT(*) AS used_slots
       FROM ${tableName}
       WHERE version_id = ?
       GROUP BY lab_id`,
      [version.id]
    );
    for (const row of rows) {
      countsByLab.set(Number(row.lab_id), Number(row.used_slots));
    }
  }

  const labReports = labs.map((lab) => {
    const usedSlots = countsByLab.get(Number(lab.id)) || 0;
    const utilizationPercent =
      totalAvailableSlots > 0
        ? Number(((usedSlots / totalAvailableSlots) * 100).toFixed(1))
        : 0;
    return {
      lab_id: lab.id,
      lab_name: lab.name,
      capacity: lab.capacity,
      used_slots: usedSlots,
      available_slots: totalAvailableSlots,
      utilization_percent: utilizationPercent
    };
  });

  return {
    version,
    totalAvailableSlots,
    labs: labReports
  };
}

/**
 * Returns the usage plan (approved lab sessions + approved practical exams) for a single lab.
 */
async function getLabUsagePlan(labId) {
  const lab = await masterDataQueries.getLabById(labId);
  if (!lab) {
    return {
      lab: null,
      labVersion: null,
      examVersion: null,
      labEntries: [],
      examEntries: []
    };
  }

  const [labVersion, examVersion] = await Promise.all([
    timetableQueries.getTimetableVersion('LAB', 'APPROVED'),
    timetableQueries.getTimetableVersion('EXAM', 'APPROVED')
  ]);

  const [labEntries, examEntries] = await Promise.all([
    labVersion
      ? timetableQueries.getLabTimetableEntries(labVersion.id, { labId })
      : Promise.resolve([]),
    examVersion
      ? timetableQueries.getExamTimetableEntries(examVersion.id, { labId })
      : Promise.resolve([])
  ]);

  return {
    lab,
    labVersion,
    examVersion,
    labEntries,
    examEntries
  };
}

/**
 * Returns approved lab sessions and approved exam duties for one faculty member.
 */
async function getFacultyDuties(facultyId) {
  const [labVersion, examVersion] = await Promise.all([
    timetableQueries.getTimetableVersion('LAB', 'APPROVED'),
    timetableQueries.getTimetableVersion('EXAM', 'APPROVED')
  ]);

  const [labDuties, examDuties] = await Promise.all([
    labVersion
      ? timetableQueries.getLabTimetableEntries(labVersion.id, { facultyId })
      : Promise.resolve([]),
    examVersion
      ? timetableQueries.getExamTimetableEntries(examVersion.id, { facultyId })
      : Promise.resolve([])
  ]);

  return {
    labVersion,
    examVersion,
    labDuties,
    examDuties
  };
}

module.exports = {
  getLabUtilization,
  getLabUsagePlan,
  getFacultyDuties
};
