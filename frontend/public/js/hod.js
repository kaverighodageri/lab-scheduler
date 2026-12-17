document.addEventListener('DOMContentLoaded', () => {
  const state = {
    timeSlots: [],
    workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    currentLabDraftId: null,
    currentExamDraftId: null
  };

  initDashboard({
    expectedRoles: ['HOD'],
    onReady: async () => {
      const [slotData, labData] = await Promise.all([
        apiFetch('/api/time-slots'),
        apiFetch('/api/labs')
      ]);
      state.timeSlots = slotData.timeSlots;
      state.workingDays = slotData.workingDays;
      populateSelectOptions(document.getElementById('hod-usage-lab'), labData.labs, (l) => l.name);

      bindEvents();
      await Promise.all([
        loadLabTimetable(),
        loadExamTimetable(),
        loadUtilization(),
        loadLabUsage()
      ]);
    }
  });

  async function loadLabTimetable() {
    const version = document.getElementById('hod-lab-version').value;
    const batchEl = document.getElementById('hod-lab-filter-batch');
    const facEl = document.getElementById('hod-lab-filter-faculty');
    const labEl = document.getElementById('hod-lab-filter-lab');

    const params = new URLSearchParams({ version });
    if (batchEl.value) params.set('batch', batchEl.value);
    if (facEl.value) params.set('faculty', facEl.value);
    if (labEl.value) params.set('lab', labEl.value);

    const data = await apiFetch(`/api/timetables/lab?${params.toString()}`);
    populateSelectOptions(batchEl, data.filters.batches, (b) => b.name, 'All Batches');
    populateSelectOptions(facEl, data.filters.faculty, (f) => f.name, 'All Faculty');
    populateSelectOptions(labEl, data.filters.labs, (l) => l.name, 'All Labs');

    renderVersionMeta(document.getElementById('hod-lab-meta'), data.version, data.message);
    renderLabTimetableGrid(
      document.getElementById('hod-lab-grid'),
      data.entries,
      state.timeSlots,
      state.workingDays,
      data.message || 'No lab timetable entries found.'
    );

    const approveBtn = document.getElementById('hod-lab-approve');
    if (data.version && data.version.status === 'DRAFT') {
      state.currentLabDraftId = data.version.id;
      approveBtn.classList.remove('hidden');
    } else {
      state.currentLabDraftId = null;
      approveBtn.classList.add('hidden');
    }
  }

  async function loadExamTimetable() {
    const version = document.getElementById('hod-exam-version').value;
    const batchEl = document.getElementById('hod-exam-filter-batch');
    const facEl = document.getElementById('hod-exam-filter-faculty');
    const labEl = document.getElementById('hod-exam-filter-lab');

    const params = new URLSearchParams({ version });
    if (batchEl.value) params.set('batch', batchEl.value);
    if (facEl.value) params.set('faculty', facEl.value);
    if (labEl.value) params.set('lab', labEl.value);

    const data = await apiFetch(`/api/timetables/exam?${params.toString()}`);
    populateSelectOptions(batchEl, data.filters.batches, (b) => b.name, 'All Batches');
    populateSelectOptions(facEl, data.filters.faculty, (f) => f.name, 'All Examiners');
    populateSelectOptions(labEl, data.filters.labs, (l) => l.name, 'All Labs');

    renderVersionMeta(document.getElementById('hod-exam-meta'), data.version, data.message);
    renderExamTimetableTable(
      document.getElementById('hod-exam-table'),
      data.entries,
      data.message || 'No exam timetable entries found.'
    );

    const approveBtn = document.getElementById('hod-exam-approve');
    if (data.version && data.version.status === 'DRAFT') {
      state.currentExamDraftId = data.version.id;
      approveBtn.classList.remove('hidden');
    } else {
      state.currentExamDraftId = null;
      approveBtn.classList.add('hidden');
    }
  }

  async function loadUtilization() {
    const type = document.getElementById('hod-util-type').value;
    const version = document.getElementById('hod-util-version').value;
    const report = await apiFetch(`/api/reports/utilization?type=${type}&version=${version}`);
    renderUtilizationReport(document.getElementById('hod-util-container'), report);
  }

  async function loadLabUsage() {
    const labId = document.getElementById('hod-usage-lab').value;
    const container = document.getElementById('hod-usage-container');
    if (!labId) {
      container.innerHTML = '<div class="empty-state">No labs available.</div>';
      return;
    }
    const plan = await apiFetch(`/api/lab-usage/${labId}`);
    renderLabUsagePlan(container, plan, state.timeSlots, state.workingDays);
  }

  async function approveDraft(versionId, typeLabel) {
    if (!versionId) return;
    const confirmed = await confirmAction(
      `Approve ${typeLabel} Timetable`,
      `Are you sure you want to approve and publish version #${versionId}? This will make it visible to all Faculty, Lab In-charges, and Students.`
    );
    if (!confirmed) return;

    try {
      await apiFetch(`/api/timetables/${versionId}/approve`, {
        method: 'POST',
        body: JSON.stringify({})
      });
      showToast(`${typeLabel} timetable approved and published`, 'success');
      if (typeLabel === 'Lab') {
        document.getElementById('hod-lab-version').value = 'approved';
        await loadLabTimetable();
      } else {
        document.getElementById('hod-exam-version').value = 'approved';
        await loadExamTimetable();
      }
      await Promise.all([loadUtilization(), loadLabUsage()]);
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function bindEvents() {
    ['hod-lab-version', 'hod-lab-filter-batch', 'hod-lab-filter-faculty', 'hod-lab-filter-lab'].forEach((id) => {
      document.getElementById(id).addEventListener('change', loadLabTimetable);
    });
    document.getElementById('hod-lab-refresh').addEventListener('click', loadLabTimetable);
    document.getElementById('hod-lab-approve').addEventListener('click', () => {
      approveDraft(state.currentLabDraftId, 'Lab');
    });

    ['hod-exam-version', 'hod-exam-filter-batch', 'hod-exam-filter-faculty', 'hod-exam-filter-lab'].forEach((id) => {
      document.getElementById(id).addEventListener('change', loadExamTimetable);
    });
    document.getElementById('hod-exam-refresh').addEventListener('click', loadExamTimetable);
    document.getElementById('hod-exam-approve').addEventListener('click', () => {
      approveDraft(state.currentExamDraftId, 'Exam');
    });

    document.getElementById('hod-util-type').addEventListener('change', loadUtilization);
    document.getElementById('hod-util-version').addEventListener('change', loadUtilization);
    document.getElementById('hod-util-refresh').addEventListener('click', loadUtilization);

    document.getElementById('hod-usage-lab').addEventListener('change', loadLabUsage);
    document.getElementById('hod-usage-refresh').addEventListener('click', loadLabUsage);
  }
});
