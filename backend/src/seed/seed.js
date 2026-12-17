const bcrypt = require('bcrypt');
const { withTransaction, closePool } = require('../engines/e3/db');

const BCRYPT_ROUNDS = 10;
const WORKING_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const EXAM_DATES = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'];

async function seedDatabase() {
  const [
    coordHash,
    hodHash,
    facultyHash,
    inchargeHash,
    studentHash
  ] = await Promise.all([
    bcrypt.hash('Coord@123', BCRYPT_ROUNDS),
    bcrypt.hash('Hod@123', BCRYPT_ROUNDS),
    bcrypt.hash('Faculty@123', BCRYPT_ROUNDS),
    bcrypt.hash('Incharge@123', BCRYPT_ROUNDS),
    bcrypt.hash('Student@123', BCRYPT_ROUNDS)
  ]);

  await withTransaction(async (conn) => {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');

    const tablesToClear = [
      'exam_timetable_entries',
      'lab_timetable_entries',
      'timetable_versions',
      'exams',
      'lab_sessions',
      'faculty_exam_availability',
      'faculty_lab_availability',
      'faculty_subjects',
      'users',
      'labs',
      'batches',
      'subjects',
      'faculty',
      'time_slots',
      'settings'
    ];

    for (const table of tablesToClear) {
      await conn.query(`TRUNCATE TABLE ${table}`);
    }

    await conn.query('SET FOREIGN_KEY_CHECKS = 1');

    // 1. Time Slots (S1..S4)
    await conn.query(
      `INSERT INTO time_slots (id, label, start_time, end_time) VALUES
       (1, 'S1', '09:00:00', '11:00:00'),
       (2, 'S2', '11:00:00', '13:00:00'),
       (3, 'S3', '14:00:00', '16:00:00'),
       (4, 'S4', '16:00:00', '18:00:00')`
    );

    // 2. Settings (5-weekday exam period, OPEN window)
    await conn.query(
      `INSERT INTO settings (\`key\`, \`value\`) VALUES
       ('exam_start_date', ?),
       ('exam_end_date', ?),
       ('exam_availability_status', 'OPEN')`,
      [EXAM_DATES[0], EXAM_DATES[EXAM_DATES.length - 1]]
    );

    // 3. 8 Faculty
    const facultyRows = [
      [1, 'Dr. Ananya Rao', 'ananya@college.edu', 'Computer Science'],
      [2, 'Prof. Vikram Mehta', 'vikram@college.edu', 'Computer Science'],
      [3, 'Dr. Priya Nair', 'priya@college.edu', 'Computer Science'],
      [4, 'Prof. Arjun Kulkarni', 'arjun@college.edu', 'Computer Science'],
      [5, 'Dr. Sneha Iyer', 'sneha@college.edu', 'Computer Science'],
      [6, 'Prof. Karthik Verma', 'karthik@college.edu', 'Computer Science'],
      [7, 'Dr. Meera Joshi', 'meera@college.edu', 'Computer Science'],
      [8, 'Prof. Rohan Desai', 'rohan@college.edu', 'Computer Science']
    ];
    await conn.query(
      'INSERT INTO faculty (id, name, email, department) VALUES ?',
      [facultyRows]
    );

    // 4. 4 Labs (2 Lab In-charges: F1 manages L1 & L2; F2 manages L3; L4 has no in-charge)
    const labRows = [
      [1, 'L1 - Systems Lab', 30, 1],
      [2, 'L2 - Networks Lab', 30, 1],
      [3, 'L3 - Database & AI Lab', 40, 2],
      [4, 'L4 - Computing Center', 60, null]
    ];
    await conn.query(
      'INSERT INTO labs (id, name, capacity, incharge_faculty_id) VALUES ?',
      [labRows]
    );

    // 5. 6 Batches (strength 25-35)
    const batchRows = [
      [1, 'CS-2A', 28, 2],
      [2, 'CS-2B', 30, 2],
      [3, 'CS-3A', 32, 3],
      [4, 'CS-3B', 35, 3],
      [5, 'CS-4A', 26, 4],
      [6, 'CS-4B', 29, 4]
    ];
    await conn.query(
      'INSERT INTO batches (id, name, strength, year) VALUES ?',
      [batchRows]
    );

    // 6. Users: 1 Coordinator, 1 HOD, 8 Faculty (2 LAB_INCHARGE + 6 FACULTY), 6 Students
    const userRows = [
      ['Coordinator User', 'coordinator@college.edu', coordHash, 'COORDINATOR', null, null],
      ['HOD Computer Science', 'hod@college.edu', hodHash, 'HOD', null, null],
      ['Dr. Ananya Rao', 'ananya@college.edu', inchargeHash, 'LAB_INCHARGE', 1, null],
      ['Prof. Vikram Mehta', 'vikram@college.edu', inchargeHash, 'LAB_INCHARGE', 2, null],
      ['Dr. Priya Nair', 'priya@college.edu', facultyHash, 'FACULTY', 3, null],
      ['Prof. Arjun Kulkarni', 'arjun@college.edu', facultyHash, 'FACULTY', 4, null],
      ['Dr. Sneha Iyer', 'sneha@college.edu', facultyHash, 'FACULTY', 5, null],
      ['Prof. Karthik Verma', 'karthik@college.edu', facultyHash, 'FACULTY', 6, null],
      ['Dr. Meera Joshi', 'meera@college.edu', facultyHash, 'FACULTY', 7, null],
      ['Prof. Rohan Desai', 'rohan@college.edu', facultyHash, 'FACULTY', 8, null],
      ['Student CS-2A', 'student.2a@college.edu', studentHash, 'STUDENT', null, 1],
      ['Student CS-2B', 'student.2b@college.edu', studentHash, 'STUDENT', null, 2],
      ['Student CS-3A', 'student.3a@college.edu', studentHash, 'STUDENT', null, 3],
      ['Student CS-3B', 'student.3b@college.edu', studentHash, 'STUDENT', null, 4],
      ['Student CS-4A', 'student.4a@college.edu', studentHash, 'STUDENT', null, 5],
      ['Student CS-4B', 'student.4b@college.edu', studentHash, 'STUDENT', null, 6]
    ];
    await conn.query(
      'INSERT INTO users (name, email, password_hash, role, faculty_id, batch_id) VALUES ?',
      [userRows]
    );

    // 7. 8 Subjects
    const subjectRows = [
      [1, 'CS201L', 'Data Structures Lab'],
      [2, 'CS202L', 'Digital Logic & Architecture Lab'],
      [3, 'CS301L', 'Operating Systems Lab'],
      [4, 'CS302L', 'Database Management Systems Lab'],
      [5, 'CS303L', 'Computer Networks Lab'],
      [6, 'CS401L', 'Machine Learning Lab'],
      [7, 'CS402L', 'Compiler Design Lab'],
      [8, 'CS403L', 'Cloud & Distributed Systems Lab']
    ];
    await conn.query(
      'INSERT INTO subjects (id, code, name) VALUES ?',
      [subjectRows]
    );

    // 8. Faculty-Subject Mappings
    const facultySubjectRows = [
      [1, 1], [3, 1], [4, 1], // CS201L
      [2, 2], [5, 2], [6, 2], // CS202L
      [1, 3], [4, 3], [7, 3], // CS301L
      [2, 4], [5, 4], [8, 4], // CS302L
      [1, 5], [3, 5], [6, 5], // CS303L
      [2, 6], [7, 6], [8, 6], // CS401L
      [3, 7], [4, 7], [7, 7], // CS402L
      [5, 8], [6, 8], [8, 8]  // CS403L
    ];
    await conn.query(
      'INSERT INTO faculty_subjects (faculty_id, subject_id) VALUES ?',
      [facultySubjectRows]
    );

    // 9. Weekly Lab Availability (broad but varied per faculty so constraints are realistic and solvable)
    const unavailableLabPattern = {
      1: new Set(['Friday:4', 'Wednesday:4']),
      2: new Set(['Monday:4', 'Thursday:4']),
      3: new Set(['Tuesday:4', 'Friday:3']),
      4: new Set(['Monday:1', 'Thursday:4']),
      5: new Set(['Wednesday:1', 'Friday:4']),
      6: new Set(['Tuesday:1', 'Thursday:3']),
      7: new Set(['Monday:4', 'Wednesday:4']),
      8: new Set(['Tuesday:4', 'Friday:1'])
    };

    const labAvailabilityRows = [];
    for (let facultyId = 1; facultyId <= 8; facultyId += 1) {
      for (const day of WORKING_DAYS) {
        for (let slotId = 1; slotId <= 4; slotId += 1) {
          if (!unavailableLabPattern[facultyId].has(`${day}:${slotId}`)) {
            labAvailabilityRows.push([facultyId, day, slotId]);
          }
        }
      }
    }
    await conn.query(
      'INSERT INTO faculty_lab_availability (faculty_id, day, slot_id) VALUES ?',
      [labAvailabilityRows]
    );

    // 10. Exam Availability (seeded for the 5 weekdays so seeded dataset is solvable out of the box)
    const examAvailabilityRows = [];
    for (let facultyId = 1; facultyId <= 8; facultyId += 1) {
      for (let dIdx = 0; dIdx < EXAM_DATES.length; dIdx += 1) {
        const examDate = EXAM_DATES[dIdx];
        for (let slotId = 1; slotId <= 4; slotId += 1) {
          // Vary one unavailable slot per day across faculty to demonstrate constraint handling
          if ((facultyId + dIdx + slotId) % 5 !== 0) {
            examAvailabilityRows.push([facultyId, examDate, slotId]);
          }
        }
      }
    }
    await conn.query(
      'INSERT INTO faculty_exam_availability (faculty_id, exam_date, slot_id) VALUES ?',
      [examAvailabilityRows]
    );

    // 11. 12 Lab Sessions with unique priorities (1..12)
    const labSessionRows = [
      [1, 3, 3, 2, 1],  // P1:  CS301L for CS-3A (2/wk)
      [2, 4, 4, 2, 2],  // P2:  CS302L for CS-3B (2/wk)
      [3, 1, 1, 2, 3],  // P3:  CS201L for CS-2A (2/wk)
      [4, 2, 2, 1, 4],  // P4:  CS202L for CS-2B (1/wk)
      [5, 1, 2, 1, 5],  // P5:  CS201L for CS-2B (1/wk)
      [6, 2, 1, 1, 6],  // P6:  CS202L for CS-2A (1/wk)
      [7, 5, 3, 1, 7],  // P7:  CS303L for CS-3A (1/wk)
      [8, 3, 4, 1, 8],  // P8:  CS301L for CS-3B (1/wk)
      [9, 6, 5, 1, 9],  // P9:  CS401L for CS-4A (1/wk)
      [10, 7, 5, 1, 10], // P10: CS402L for CS-4A (1/wk)
      [11, 6, 6, 1, 11], // P11: CS401L for CS-4B (1/wk)
      [12, 8, 6, 1, 12]  // P12: CS403L for CS-4B (1/wk)
    ];
    await conn.query(
      'INSERT INTO lab_sessions (id, subject_id, batch_id, sessions_per_week, priority) VALUES ?',
      [labSessionRows]
    );

    // 12. 6 Practical Exams with unique priorities (1..6)
    const examRows = [
      [1, 1, 1, 1], // P1: CS201L for CS-2A
      [2, 2, 2, 2], // P2: CS202L for CS-2B
      [3, 3, 3, 3], // P3: CS301L for CS-3A
      [4, 4, 4, 4], // P4: CS302L for CS-3B
      [5, 6, 5, 5], // P5: CS401L for CS-4A
      [6, 8, 6, 6]  // P6: CS403L for CS-4B
    ];
    await conn.query(
      'INSERT INTO exams (id, subject_id, batch_id, priority) VALUES ?',
      [examRows]
    );
  });

  console.log('Seed completed successfully.');
}

if (require.main === module) {
  seedDatabase()
    .then(async () => {
      await closePool();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await closePool();
      process.exit(1);
    });
}

module.exports = { seedDatabase };
