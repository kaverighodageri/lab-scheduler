document.addEventListener('DOMContentLoaded', () => {
  const state = {
    timeSlots: [],
    workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']
  };

  initDashboard({
    expectedRoles: ['STUDENT'],
    onReady: async () => {
      const slotData = await apiFetch('/api/time-slots');
      state.timeSlots = slotData.timeSlots;
      state.workingDays = slotData.workingDays;

      document.getElementById('stu-lab-refresh').addEventListener('click', loadMyLabTimetable);
      document.getElementById('stu-exam-refresh').addEventListener('click', loadMyExamTimetable);

      await Promise.all([loadMyLabTimetable(), loadMyExamTimetable()]);
    }
  });

  async function loadMyLabTimetable() {
    const data = await apiFetch('/api/timetables/lab?version=approved');
    renderVersionMeta(document.getElementById('stu-lab-meta'), data.version, data.message);
    renderLabTimetableGrid(
      document.getElementById('stu-lab-grid'),
      data.entries,
      state.timeSlots,
      state.workingDays,
      data.message || 'No lab sessions scheduled for your batch.'
    );
  }

  async function loadMyExamTimetable() {
    const data = await apiFetch('/api/timetables/exam?version=approved');
    renderVersionMeta(document.getElementById('stu-exam-meta'), data.version, data.message);
    renderExamTimetableTable(
      document.getElementById('stu-exam-table'),
      data.entries,
      data.message || 'No practical exams scheduled for your batch.'
    );
  }
});
