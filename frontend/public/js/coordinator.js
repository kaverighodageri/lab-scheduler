document.addEventListener('DOMContentLoaded', () => {
  const state = {
    timeSlots: [],
    workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    faculty: [],
    labs: [],
    batches: [],
    subjects: [],
    mappings: [],
    labSessions: [],
    exams: [],
    users: []
  };

  initDashboard({
    expectedRoles: ['COORDINATOR'],
    onReady: async () => {
      await loadAllMasterData();
      bindEvents();
      await Promise.all([
        loadCoordLabTimetable(),
        loadCoordExamTimetable(),
        loadUtilization(),
        loadSettingsAndExamOverview()
      ]);
    }
  });

  async function loadAllMasterData() {
    const [
      slotData,
      facData,
      labData,
      batchData,
      subjData,
      mapData,
      lsData,
      exData,
      userData
    ] = await Promise.all([
      apiFetch('/api/time-slots'),
      apiFetch('/api/faculty'),
      apiFetch('/api/labs'),
      apiFetch('/api/batches'),
      apiFetch('/api/subjects'),
      apiFetch('/api/faculty-subjects'),
      apiFetch('/api/lab-sessions'),
      apiFetch('/api/exams'),
      apiFetch('/api/users')
    ]);

    state.timeSlots = slotData.timeSlots;
    state.workingDays = slotData.workingDays;
    state.faculty = facData.faculty;
    state.labs = labData.labs;
    state.batches = batchData.batches;
    state.subjects = subjData.subjects;
    state.mappings = mapData.mappings;
    state.labSessions = lsData.labSessions;
    state.exams = exData.exams;
    state.users = userData.users;

    refreshDropdowns();
    renderFacultyTable();
    renderLabsTable();
    renderBatchesTable();
    renderSubjectsTable();
    renderMappingsView();
    renderLabSessionsTable();
    renderExamsTable();
    renderUsersTable();
    await loadSelectedFacultyLabAvailability();
  }

  function refreshDropdowns() {
    populateSelectOptions(document.getElementById('lab-incharge'), state.faculty, (f) => f.name, '-- None --');
    populateSelectOptions(document.getElementById('user-faculty-id'), state.faculty, (f) => f.name, '-- Select Faculty --');
    populateSelectOptions(document.getElementById('user-batch-id'), state.batches, (b) => b.name, '-- Select Batch --');
    populateSelectOptions(document.getElementById('ls-subject'), state.subjects, (s) => `${s.code} — ${s.name}`);
    populateSelectOptions(document.getElementById('ls-batch'), state.batches, (b) => `${b.name} (${b.strength})`);
    populateSelectOptions(document.getElementById('ex-subject'), state.subjects, (s) => `${s.code} — ${s.name}`);
    populateSelectOptions(document.getElementById('ex-batch'), state.batches, (b) => `${b.name} (${b.strength})`);
    populateSelectOptions(document.getElementById('map-faculty'), state.faculty, (f) => f.name);
    populateSelectOptions(document.getElementById('lab-avail-faculty'), state.faculty, (f) => f.name);
    populateSelectOptions(document.getElementById('coord-usage-lab'), state.labs, (l) => l.name);
  }

  /* -------------------- Generation & Conflict Report -------------------- */

  function renderGenerationOutcome(title, data, isError, errObj) {
    const card = document.getElementById('gen-status-card');
    const body = document.getElementById('gen-status-body');
    card.classList.remove('hidden');

    if (!isError) {
      const extra = data.exam_availability_status
        ? `<div>Exam availability window is now <strong>${escapeHtml(data.exam_availability_status)}</strong>.</div>`
        : '';
      body.innerHTML = `
        <div class="alert alert-success">
          <strong>${escapeHtml(title)} succeeded!</strong>
          <div>Saved as <strong>${escapeHtml(data.version.status)}</strong> (Version #${escapeHtml(data.version.id)}).</div>
          <div>Entries placed: <strong>${escapeHtml(data.entriesCount)}</strong> in <strong>${escapeHtml(data.durationMs)} ms</strong>.</div>
          ${extra}
        </div>
      `;
      return;
    }

    if (errObj.code === 'VALIDATION_FAILED' && errObj.details && Array.isArray(errObj.details.errors)) {
      const itemsHtml = errObj.details.errors
        .map((e) => `<li><strong>${escapeHtml(e.itemLabel)}:</strong> ${escapeHtml(e.reason)}</li>`)
        .join('');
      body.innerHTML = `
        <div class="alert alert-error">
          <strong>${escapeHtml(title)} stopped by pre-generation validation:</strong>
          <ul>${itemsHtml}</ul>
        </div>
      `;
      return;
    }

    const report = errObj.details || {};
    const counts = report.reasonCounts || {};
    const detailsList = Array.isArray(report.details)
      ? `<ul>${report.details.map((d) => `<li>${escapeHtml(d)}</li>`).join('')}</ul>`
      : '';

    body.innerHTML = `
      <div class="alert alert-error">
        <strong>${escapeHtml(errObj.message)}</strong>
        <p style="margin:8px 0 4px;"><strong>Rejected option counts:</strong>
          Faculty busy: ${escapeHtml(counts.faculty_busy || 0)},
          Lab busy: ${escapeHtml(counts.lab_busy || 0)},
          Batch busy: ${escapeHtml(counts.batch_busy || 0)},
          Capacity: ${escapeHtml(counts.capacity || 0)},
          Availability: ${escapeHtml(counts.availability || 0)},
          Calendar clash: ${escapeHtml(counts.calendar_clash || 0)}
        </p>
        ${detailsList}
      </div>
    `;
  }

  async function handleGenerate(type) {
    const btn = document.getElementById(type === 'LAB' ? 'btn-gen-lab' : 'btn-gen-exam');
    const origText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Generating (solving constraints)...';

    const url = type === 'LAB' ? '/api/timetables/lab/generate' : '/api/timetables/exam/generate';
    const label = type === 'LAB' ? 'Lab Timetable Generation' : 'Exam Timetable Generation';

    try {
      const data = await apiFetch(url, { method: 'POST', body: JSON.stringify({}) });
      renderGenerationOutcome(label, data, false, null);
      showToast(`${label} saved as DRAFT`, 'success');
      if (type === 'LAB') {
        document.getElementById('coord-lab-version').value = 'draft';
        await loadCoordLabTimetable();
      } else {
        document.getElementById('coord-exam-version').value = 'draft';
        await Promise.all([loadCoordExamTimetable(), loadSettingsAndExamOverview()]);
      }
      await loadUtilization();
    } catch (err) {
      renderGenerationOutcome(label, null, true, err);
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = origText;
    }
  }

  /* -------------------- Timetable Views -------------------- */

  async function loadCoordLabTimetable() {
    const version = document.getElementById('coord-lab-version').value;
    const batchEl = document.getElementById('coord-lab-filter-batch');
    const facEl = document.getElementById('coord-lab-filter-faculty');
    const labEl = document.getElementById('coord-lab-filter-lab');

    const params = new URLSearchParams({ version });
    if (batchEl.value) params.set('batch', batchEl.value);
    if (facEl.value) params.set('faculty', facEl.value);
    if (labEl.value) params.set('lab', labEl.value);

    const data = await apiFetch(`/api/timetables/lab?${params.toString()}`);
    populateSelectOptions(batchEl, data.filters.batches, (b) => b.name, 'All Batches');
    populateSelectOptions(facEl, data.filters.faculty, (f) => f.name, 'All Faculty');
    populateSelectOptions(labEl, data.filters.labs, (l) => l.name, 'All Labs');

    renderVersionMeta(document.getElementById('coord-lab-meta'), data.version, data.message);
    renderLabTimetableGrid(
      document.getElementById('coord-lab-grid'),
      data.entries,
      state.timeSlots,
      state.workingDays,
      data.message || 'No entries match the selected filters.'
    );
  }

  async function loadCoordExamTimetable() {
    const version = document.getElementById('coord-exam-version').value;
    const batchEl = document.getElementById('coord-exam-filter-batch');
    const facEl = document.getElementById('coord-exam-filter-faculty');
    const labEl = document.getElementById('coord-exam-filter-lab');

    const params = new URLSearchParams({ version });
    if (batchEl.value) params.set('batch', batchEl.value);
    if (facEl.value) params.set('faculty', facEl.value);
    if (labEl.value) params.set('lab', labEl.value);

    const data = await apiFetch(`/api/timetables/exam?${params.toString()}`);
    populateSelectOptions(batchEl, data.filters.batches, (b) => b.name, 'All Batches');
    populateSelectOptions(facEl, data.filters.faculty, (f) => f.name, 'All Examiners');
    populateSelectOptions(labEl, data.filters.labs, (l) => l.name, 'All Labs');

    renderVersionMeta(document.getElementById('coord-exam-meta'), data.version, data.message);
    renderExamTimetableTable(
      document.getElementById('coord-exam-table'),
      data.entries,
      data.message || 'No exam entries match the selected filters.'
    );
  }

  /* -------------------- Utilization & Lab Usage -------------------- */

  async function loadUtilization() {
    const type = document.getElementById('util-type').value;
    const version = document.getElementById('util-version').value;
    const report = await apiFetch(`/api/reports/utilization?type=${type}&version=${version}`);
    renderUtilizationReport(document.getElementById('util-container'), report);
  }

  async function loadCoordLabUsage() {
    const labId = document.getElementById('coord-usage-lab').value;
    const container = document.getElementById('coord-usage-container');
    if (!labId) {
      container.innerHTML = '<div class="empty-state">No labs available.</div>';
      return;
    }
    const plan = await apiFetch(`/api/lab-usage/${labId}`);
    renderLabUsagePlan(container, plan, state.timeSlots, state.workingDays);
  }

  /* -------------------- Weekly Lab Availability -------------------- */

  async function loadSelectedFacultyLabAvailability() {
    const facultyId = document.getElementById('lab-avail-faculty').value;
    const container = document.getElementById('lab-avail-grid');
    if (!facultyId) {
      container.innerHTML = '<div class="empty-state">Add a faculty member first.</div>';
      return;
    }

    const data = await apiFetch(`/api/availability/lab/${facultyId}`);
    const selected = new Set(data.slots.map((s) => `${s.day}|${s.slot_id}`));

    const headers = state.workingDays.map((d) => `<th>${escapeHtml(d)}</th>`).join('');
    const rows = state.timeSlots
      .map((slot) => {
        const cells = state.workingDays
          .map((day) => {
            const checked = selected.has(`${day}|${slot.id}`) ? 'checked' : '';
            return `
              <td class="avail-cell">
                <input type="checkbox" class="lab-avail-cb" data-day="${escapeHtml(day)}" data-slot="${slot.id}" ${checked}>
              </td>
            `;
          })
          .join('');
        return `
          <tr>
            <td class="tt-slot-col">
              <div>${escapeHtml(slot.label)}</div>
              <small class="muted">${escapeHtml(slot.start_time.slice(0, 5))} - ${escapeHtml(slot.end_time.slice(0, 5))}</small>
            </td>
            ${cells}
          </tr>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Time Slot</th>${headers}</tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  }

  async function saveLabAvailability() {
    const facultyId = document.getElementById('lab-avail-faculty').value;
    if (!facultyId) return;
    const slots = [];
    document.querySelectorAll('.lab-avail-cb:checked').forEach((cb) => {
      slots.push({ day: cb.dataset.day, slot_id: Number(cb.dataset.slot) });
    });

    await apiFetch(`/api/availability/lab/${facultyId}`, {
      method: 'PUT',
      body: JSON.stringify({ slots })
    });
    showToast('Weekly lab availability saved', 'success');
  }

  /* -------------------- Settings & Exam Availability Overview -------------------- */

  async function loadSettingsAndExamOverview() {
    const [settingsRes, overviewRes] = await Promise.all([
      apiFetch('/api/settings'),
      apiFetch('/api/availability/exam')
    ]);

    const s = settingsRes.settings;
    document.getElementById('set-start-date').value = s.exam_start_date;
    document.getElementById('set-end-date').value = s.exam_end_date;
    document.getElementById('set-avail-status').value = s.exam_availability_status;

    const counts = new Map();
    for (const f of state.faculty) counts.set(Number(f.id), 0);
    for (const row of overviewRes.availability) {
      counts.set(Number(row.faculty_id), (counts.get(Number(row.faculty_id)) || 0) + 1);
    }

    const rows = state.faculty
      .map((f) => {
        const c = counts.get(Number(f.id)) || 0;
        const badge = c > 0
          ? `<span class="badge badge-approved">${c} slots</span>`
          : '<span class="badge badge-closed">0 slots (Unavailable)</span>';
        return `
          <tr>
            <td>${escapeHtml(f.name)}</td>
            <td>${escapeHtml(f.email)}</td>
            <td>${badge}</td>
          </tr>
        `;
      })
      .join('');

    document.getElementById('exam-avail-overview').innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Faculty</th><th>Email</th><th>Submitted Exam Slots</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  }

  /* -------------------- Master Data Renderers -------------------- */

  function renderFacultyTable() {
    const el = document.getElementById('fac-table');
    if (state.faculty.length === 0) {
      el.innerHTML = '<div class="empty-state">No faculty records found.</div>';
      return;
    }
    el.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Email</th><th>Department</th><th>Actions</th></tr></thead>
          <tbody>
            ${state.faculty
              .map(
                (f) => `
                  <tr>
                    <td>${escapeHtml(f.name)}</td>
                    <td>${escapeHtml(f.email)}</td>
                    <td>${escapeHtml(f.department)}</td>
                    <td class="btn-row">
                      <button class="btn btn-outline btn-sm" data-edit-fac="${f.id}">Edit</button>
                      <button class="btn btn-danger btn-sm" data-del-fac="${f.id}">Delete</button>
                    </td>
                  </tr>
                `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderLabsTable() {
    const el = document.getElementById('lab-table');
    if (state.labs.length === 0) {
      el.innerHTML = '<div class="empty-state">No labs found.</div>';
      return;
    }
    el.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Capacity</th><th>Lab In-charge</th><th>Actions</th></tr></thead>
          <tbody>
            ${state.labs
              .map(
                (l) => `
                  <tr>
                    <td>${escapeHtml(l.name)}</td>
                    <td>${escapeHtml(l.capacity)}</td>
                    <td>${escapeHtml(l.incharge_faculty_name || 'Unassigned')}</td>
                    <td class="btn-row">
                      <button class="btn btn-outline btn-sm" data-edit-lab="${l.id}">Edit</button>
                      <button class="btn btn-danger btn-sm" data-del-lab="${l.id}">Delete</button>
                    </td>
                  </tr>
                `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderBatchesTable() {
    const el = document.getElementById('batch-table');
    if (state.batches.length === 0) {
      el.innerHTML = '<div class="empty-state">No batches found.</div>';
      return;
    }
    el.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Strength</th><th>Year</th><th>Actions</th></tr></thead>
          <tbody>
            ${state.batches
              .map(
                (b) => `
                  <tr>
                    <td>${escapeHtml(b.name)}</td>
                    <td>${escapeHtml(b.strength)}</td>
                    <td>Year ${escapeHtml(b.year)}</td>
                    <td class="btn-row">
                      <button class="btn btn-outline btn-sm" data-edit-batch="${b.id}">Edit</button>
                      <button class="btn btn-danger btn-sm" data-del-batch="${b.id}">Delete</button>
                    </td>
                  </tr>
                `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderSubjectsTable() {
    const el = document.getElementById('subj-table');
    if (state.subjects.length === 0) {
      el.innerHTML = '<div class="empty-state">No subjects found.</div>';
      return;
    }
    el.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Code</th><th>Name</th><th>Actions</th></tr></thead>
          <tbody>
            ${state.subjects
              .map(
                (s) => `
                  <tr>
                    <td><strong>${escapeHtml(s.code)}</strong></td>
                    <td>${escapeHtml(s.name)}</td>
                    <td class="btn-row">
                      <button class="btn btn-outline btn-sm" data-edit-subj="${s.id}">Edit</button>
                      <button class="btn btn-danger btn-sm" data-del-subj="${s.id}">Delete</button>
                    </td>
                  </tr>
                `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderMappingsView() {
    const facSelect = document.getElementById('map-faculty');
    const facId = Number(facSelect.value);
    const cbContainer = document.getElementById('map-checkboxes');

    if (!facId || state.subjects.length === 0) {
      cbContainer.innerHTML = '<div class="empty-state">Select a faculty member and ensure subjects exist.</div>';
    } else {
      const assigned = new Set(
        state.mappings
          .filter((m) => Number(m.faculty_id) === facId)
          .map((m) => Number(m.subject_id))
      );

      cbContainer.innerHTML = state.subjects
        .map(
          (s) => `
            <label class="checkbox-card">
              <input type="checkbox" class="map-subj-cb" value="${s.id}" ${assigned.has(Number(s.id)) ? 'checked' : ''}>
              <span><strong>${escapeHtml(s.code)}</strong> — ${escapeHtml(s.name)}</span>
            </label>
          `
        )
        .join('');
    }

    const tbl = document.getElementById('map-table');
    if (state.mappings.length === 0) {
      tbl.innerHTML = '<div class="empty-state">No faculty-subject mappings found.</div>';
      return;
    }
    tbl.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Faculty</th><th>Subject</th><th>Actions</th></tr></thead>
          <tbody>
            ${state.mappings
              .map(
                (m) => `
                  <tr>
                    <td>${escapeHtml(m.faculty_name)}</td>
                    <td>${escapeHtml(m.subject_code)} — ${escapeHtml(m.subject_name)}</td>
                    <td>
                      <button class="btn btn-danger btn-sm" data-del-map="${m.faculty_id}:${m.subject_id}">Remove</button>
                    </td>
                  </tr>
                `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderLabSessionsTable() {
    const el = document.getElementById('ls-table');
    if (state.labSessions.length === 0) {
      el.innerHTML = '<div class="empty-state">No lab sessions configured.</div>';
      return;
    }
    el.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Priority</th>
              <th>Subject</th>
              <th>Batch (Strength)</th>
              <th>Sessions / Week</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${state.labSessions
              .map(
                (ls) => `
                  <tr>
                    <td><strong>#${escapeHtml(ls.priority ?? 'Missing')}</strong></td>
                    <td>${escapeHtml(ls.subject_code)} — ${escapeHtml(ls.subject_name)}</td>
                    <td>${escapeHtml(ls.batch_name)} (${escapeHtml(ls.batch_strength)})</td>
                    <td>${escapeHtml(ls.sessions_per_week)}</td>
                    <td class="btn-row">
                      <button class="btn btn-outline btn-sm" data-edit-ls="${ls.id}">Edit</button>
                      <button class="btn btn-danger btn-sm" data-del-ls="${ls.id}">Delete</button>
                    </td>
                  </tr>
                `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderExamsTable() {
    const el = document.getElementById('ex-table');
    if (state.exams.length === 0) {
      el.innerHTML = '<div class="empty-state">No practical exams configured.</div>';
      return;
    }
    el.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Priority</th>
              <th>Subject</th>
              <th>Batch (Strength)</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${state.exams
              .map(
                (ex) => `
                  <tr>
                    <td><strong>#${escapeHtml(ex.priority ?? 'Missing')}</strong></td>
                    <td>${escapeHtml(ex.subject_code)} — ${escapeHtml(ex.subject_name)}</td>
                    <td>${escapeHtml(ex.batch_name)} (${escapeHtml(ex.batch_strength)})</td>
                    <td class="btn-row">
                      <button class="btn btn-outline btn-sm" data-edit-ex="${ex.id}">Edit</button>
                      <button class="btn btn-danger btn-sm" data-del-ex="${ex.id}">Delete</button>
                    </td>
                  </tr>
                `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function renderUsersTable() {
    const el = document.getElementById('user-table');
    if (state.users.length === 0) {
      el.innerHTML = '<div class="empty-state">No managed user accounts found.</div>';
      return;
    }
    el.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Linked Record</th><th>Actions</th></tr></thead>
          <tbody>
            ${state.users
              .map((u) => {
                const linked = u.faculty_name || u.batch_name || '-';
                return `
                  <tr>
                    <td>${escapeHtml(u.name)}</td>
                    <td>${escapeHtml(u.email)}</td>
                    <td><span class="badge badge-approved">${escapeHtml(u.role)}</span></td>
                    <td>${escapeHtml(linked)}</td>
                    <td class="btn-row">
                      <button class="btn btn-outline btn-sm" data-edit-user="${u.id}">Edit / Reset PW</button>
                      <button class="btn btn-danger btn-sm" data-del-user="${u.id}">Delete</button>
                    </td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  /* -------------------- Event Binding -------------------- */

  function toggleUserRoleFields() {
    const role = document.getElementById('user-role').value;
    const isStudent = role === 'STUDENT';
    document.getElementById('user-faculty-wrap').classList.toggle('hidden', isStudent);
    document.getElementById('user-batch-wrap').classList.toggle('hidden', !isStudent);
  }

  function bindEvents() {
    document.getElementById('btn-gen-lab').addEventListener('click', () => handleGenerate('LAB'));
    document.getElementById('btn-gen-exam').addEventListener('click', () => handleGenerate('EXAM'));

    ['coord-lab-version', 'coord-lab-filter-batch', 'coord-lab-filter-faculty', 'coord-lab-filter-lab'].forEach((id) => {
      document.getElementById(id).addEventListener('change', loadCoordLabTimetable);
    });
    document.getElementById('coord-lab-refresh').addEventListener('click', loadCoordLabTimetable);

    ['coord-exam-version', 'coord-exam-filter-batch', 'coord-exam-filter-faculty', 'coord-exam-filter-lab'].forEach((id) => {
      document.getElementById(id).addEventListener('change', loadCoordExamTimetable);
    });
    document.getElementById('coord-exam-refresh').addEventListener('click', loadCoordExamTimetable);

    document.getElementById('util-refresh').addEventListener('click', loadUtilization);
    document.getElementById('util-type').addEventListener('change', loadUtilization);
    document.getElementById('util-version').addEventListener('change', loadUtilization);
    document.getElementById('coord-usage-load').addEventListener('click', loadCoordLabUsage);

    document.getElementById('lab-avail-faculty').addEventListener('change', loadSelectedFacultyLabAvailability);
    document.getElementById('lab-avail-select-all').addEventListener('click', () => {
      document.querySelectorAll('.lab-avail-cb').forEach((cb) => { cb.checked = true; });
    });
    document.getElementById('lab-avail-clear-all').addEventListener('click', () => {
      document.querySelectorAll('.lab-avail-cb').forEach((cb) => { cb.checked = false; });
    });
    document.getElementById('lab-avail-save').addEventListener('click', () => {
      saveLabAvailability().catch((err) => showToast(err.message, 'error'));
    });

    document.getElementById('settings-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiFetch('/api/settings', {
          method: 'PUT',
          body: JSON.stringify({
            exam_start_date: document.getElementById('set-start-date').value,
            exam_end_date: document.getElementById('set-end-date').value,
            exam_availability_status: document.getElementById('set-avail-status').value
          })
        });
        showToast('Exam period and availability settings saved', 'success');
        await loadSettingsAndExamOverview();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
    document.getElementById('exam-avail-overview-refresh').addEventListener('click', loadSettingsAndExamOverview);

    // Mappings
    document.getElementById('map-faculty').addEventListener('change', renderMappingsView);
    document.getElementById('map-save').addEventListener('click', async () => {
      const facultyId = Number(document.getElementById('map-faculty').value);
      const subjectIds = [...document.querySelectorAll('.map-subj-cb:checked')].map((cb) => Number(cb.value));
      try {
        await apiFetch(`/api/faculty-subjects/${facultyId}`, {
          method: 'PUT',
          body: JSON.stringify({ subject_ids: subjectIds })
        });
        showToast('Faculty-subject mappings updated', 'success');
        await loadAllMasterData();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    // Lab Session Form
    const lsCancel = document.getElementById('ls-cancel');
    function resetLsForm() {
      document.getElementById('ls-id').value = '';
      document.getElementById('ls-spw').value = '1';
      document.getElementById('ls-priority').value = '';
      document.getElementById('ls-form-title').textContent = 'Add Lab Session';
      lsCancel.classList.add('hidden');
    }
    lsCancel.addEventListener('click', resetLsForm);
    document.getElementById('ls-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('ls-id').value;
      const payload = {
        subject_id: Number(document.getElementById('ls-subject').value),
        batch_id: Number(document.getElementById('ls-batch').value),
        sessions_per_week: Number(document.getElementById('ls-spw').value),
        priority: Number(document.getElementById('ls-priority').value)
      };
      try {
        await apiFetch(id ? `/api/lab-sessions/${id}` : '/api/lab-sessions', {
          method: id ? 'PUT' : 'POST',
          body: JSON.stringify(payload)
        });
        showToast(id ? 'Lab session updated' : 'Lab session added', 'success');
        resetLsForm();
        await loadAllMasterData();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    // Exam Form
    const exCancel = document.getElementById('ex-cancel');
    function resetExForm() {
      document.getElementById('ex-id').value = '';
      document.getElementById('ex-priority').value = '';
      document.getElementById('ex-form-title').textContent = 'Add Practical Exam';
      exCancel.classList.add('hidden');
    }
    exCancel.addEventListener('click', resetExForm);
    document.getElementById('ex-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('ex-id').value;
      const payload = {
        subject_id: Number(document.getElementById('ex-subject').value),
        batch_id: Number(document.getElementById('ex-batch').value),
        priority: Number(document.getElementById('ex-priority').value)
      };
      try {
        await apiFetch(id ? `/api/exams/${id}` : '/api/exams', {
          method: id ? 'PUT' : 'POST',
          body: JSON.stringify(payload)
        });
        showToast(id ? 'Exam updated' : 'Exam added', 'success');
        resetExForm();
        await loadAllMasterData();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    // Faculty Form
    const facCancel = document.getElementById('fac-cancel');
    function resetFacForm() {
      document.getElementById('fac-id').value = '';
      document.getElementById('fac-name').value = '';
      document.getElementById('fac-email').value = '';
      document.getElementById('fac-dept').value = 'Computer Science';
      document.getElementById('fac-form-title').textContent = 'Add Faculty';
      facCancel.classList.add('hidden');
    }
    facCancel.addEventListener('click', resetFacForm);
    document.getElementById('fac-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('fac-id').value;
      const payload = {
        name: document.getElementById('fac-name').value.trim(),
        email: document.getElementById('fac-email').value.trim(),
        department: document.getElementById('fac-dept').value.trim()
      };
      try {
        await apiFetch(id ? `/api/faculty/${id}` : '/api/faculty', {
          method: id ? 'PUT' : 'POST',
          body: JSON.stringify(payload)
        });
        showToast(id ? 'Faculty updated' : 'Faculty created', 'success');
        resetFacForm();
        await loadAllMasterData();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    // Labs Form
    const labCancel = document.getElementById('lab-cancel');
    function resetLabForm() {
      document.getElementById('lab-id').value = '';
      document.getElementById('lab-name').value = '';
      document.getElementById('lab-capacity').value = '';
      document.getElementById('lab-incharge').value = '';
      document.getElementById('lab-form-title').textContent = 'Add Lab';
      labCancel.classList.add('hidden');
    }
    labCancel.addEventListener('click', resetLabForm);
    document.getElementById('lab-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('lab-id').value;
      const inchargeVal = document.getElementById('lab-incharge').value;
      const payload = {
        name: document.getElementById('lab-name').value.trim(),
        capacity: Number(document.getElementById('lab-capacity').value),
        incharge_faculty_id: inchargeVal ? Number(inchargeVal) : null
      };
      try {
        await apiFetch(id ? `/api/labs/${id}` : '/api/labs', {
          method: id ? 'PUT' : 'POST',
          body: JSON.stringify(payload)
        });
        showToast(id ? 'Lab updated' : 'Lab created', 'success');
        resetLabForm();
        await loadAllMasterData();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    // Batches Form
    const batchCancel = document.getElementById('batch-cancel');
    function resetBatchForm() {
      document.getElementById('batch-id').value = '';
      document.getElementById('batch-name').value = '';
      document.getElementById('batch-strength').value = '';
      document.getElementById('batch-year').value = '';
      document.getElementById('batch-form-title').textContent = 'Add Batch';
      batchCancel.classList.add('hidden');
    }
    batchCancel.addEventListener('click', resetBatchForm);
    document.getElementById('batch-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('batch-id').value;
      const payload = {
        name: document.getElementById('batch-name').value.trim(),
        strength: Number(document.getElementById('batch-strength').value),
        year: Number(document.getElementById('batch-year').value)
      };
      try {
        await apiFetch(id ? `/api/batches/${id}` : '/api/batches', {
          method: id ? 'PUT' : 'POST',
          body: JSON.stringify(payload)
        });
        showToast(id ? 'Batch updated' : 'Batch created', 'success');
        resetBatchForm();
        await loadAllMasterData();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    // Subjects Form
    const subjCancel = document.getElementById('subj-cancel');
    function resetSubjForm() {
      document.getElementById('subj-id').value = '';
      document.getElementById('subj-code').value = '';
      document.getElementById('subj-name').value = '';
      document.getElementById('subj-form-title').textContent = 'Add Subject';
      subjCancel.classList.add('hidden');
    }
    subjCancel.addEventListener('click', resetSubjForm);
    document.getElementById('subj-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('subj-id').value;
      const payload = {
        code: document.getElementById('subj-code').value.trim(),
        name: document.getElementById('subj-name').value.trim()
      };
      try {
        await apiFetch(id ? `/api/subjects/${id}` : '/api/subjects', {
          method: id ? 'PUT' : 'POST',
          body: JSON.stringify(payload)
        });
        showToast(id ? 'Subject updated' : 'Subject created', 'success');
        resetSubjForm();
        await loadAllMasterData();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    // Users Form
    const userCancel = document.getElementById('user-cancel');
    document.getElementById('user-role').addEventListener('change', toggleUserRoleFields);
    toggleUserRoleFields();
    function resetUserForm() {
      document.getElementById('user-id').value = '';
      document.getElementById('user-name').value = '';
      document.getElementById('user-email').value = '';
      document.getElementById('user-password').value = '';
      document.getElementById('user-role').value = 'FACULTY';
      document.getElementById('user-faculty-id').value = '';
      document.getElementById('user-batch-id').value = '';
      document.getElementById('user-pw-hint').textContent = '';
      document.getElementById('user-form-title').textContent = 'Create User Account';
      userCancel.classList.add('hidden');
      toggleUserRoleFields();
    }
    userCancel.addEventListener('click', resetUserForm);
    document.getElementById('user-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('user-id').value;
      const role = document.getElementById('user-role').value;
      const password = document.getElementById('user-password').value;
      if (!id && !password) {
        showToast('Password is required when creating a new account', 'error');
        return;
      }
      const payload = {
        name: document.getElementById('user-name').value.trim(),
        email: document.getElementById('user-email').value.trim(),
        role,
        faculty_id: role === 'STUDENT' ? null : (Number(document.getElementById('user-faculty-id').value) || null),
        batch_id: role === 'STUDENT' ? (Number(document.getElementById('user-batch-id').value) || null) : null
      };
      if (password) payload.password = password;
      try {
        await apiFetch(id ? `/api/users/${id}` : '/api/users', {
          method: id ? 'PUT' : 'POST',
          body: JSON.stringify(payload)
        });
        showToast(id ? 'User account updated' : 'User account created', 'success');
        resetUserForm();
        await loadAllMasterData();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    // Delegated table edit / delete clicks
    document.querySelector('.content').addEventListener('click', async (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;

      try {
        if (btn.dataset.editFac) {
          const item = state.faculty.find((f) => Number(f.id) === Number(btn.dataset.editFac));
          if (!item) return;
          document.getElementById('fac-id').value = item.id;
          document.getElementById('fac-name').value = item.name;
          document.getElementById('fac-email').value = item.email;
          document.getElementById('fac-dept').value = item.department;
          document.getElementById('fac-form-title').textContent = `Edit Faculty: ${item.name}`;
          facCancel.classList.remove('hidden');
        } else if (btn.dataset.delFac) {
          if (await confirmAction('Delete Faculty', 'Are you sure you want to delete this faculty member?')) {
            await apiFetch(`/api/faculty/${btn.dataset.delFac}`, { method: 'DELETE' });
            showToast('Faculty deleted', 'success');
            await loadAllMasterData();
          }
        } else if (btn.dataset.editLab) {
          const item = state.labs.find((l) => Number(l.id) === Number(btn.dataset.editLab));
          if (!item) return;
          document.getElementById('lab-id').value = item.id;
          document.getElementById('lab-name').value = item.name;
          document.getElementById('lab-capacity').value = item.capacity;
          document.getElementById('lab-incharge').value = item.incharge_faculty_id || '';
          document.getElementById('lab-form-title').textContent = `Edit Lab: ${item.name}`;
          labCancel.classList.remove('hidden');
        } else if (btn.dataset.delLab) {
          if (await confirmAction('Delete Lab', 'Are you sure you want to delete this lab?')) {
            await apiFetch(`/api/labs/${btn.dataset.delLab}`, { method: 'DELETE' });
            showToast('Lab deleted', 'success');
            await loadAllMasterData();
          }
        } else if (btn.dataset.editBatch) {
          const item = state.batches.find((b) => Number(b.id) === Number(btn.dataset.editBatch));
          if (!item) return;
          document.getElementById('batch-id').value = item.id;
          document.getElementById('batch-name').value = item.name;
          document.getElementById('batch-strength').value = item.strength;
          document.getElementById('batch-year').value = item.year;
          document.getElementById('batch-form-title').textContent = `Edit Batch: ${item.name}`;
          batchCancel.classList.remove('hidden');
        } else if (btn.dataset.delBatch) {
          if (await confirmAction('Delete Batch', 'Are you sure you want to delete this batch?')) {
            await apiFetch(`/api/batches/${btn.dataset.delBatch}`, { method: 'DELETE' });
            showToast('Batch deleted', 'success');
            await loadAllMasterData();
          }
        } else if (btn.dataset.editSubj) {
          const item = state.subjects.find((s) => Number(s.id) === Number(btn.dataset.editSubj));
          if (!item) return;
          document.getElementById('subj-id').value = item.id;
          document.getElementById('subj-code').value = item.code;
          document.getElementById('subj-name').value = item.name;
          document.getElementById('subj-form-title').textContent = `Edit Subject: ${item.code}`;
          subjCancel.classList.remove('hidden');
        } else if (btn.dataset.delSubj) {
          if (await confirmAction('Delete Subject', 'Are you sure you want to delete this subject?')) {
            await apiFetch(`/api/subjects/${btn.dataset.delSubj}`, { method: 'DELETE' });
            showToast('Subject deleted', 'success');
            await loadAllMasterData();
          }
        } else if (btn.dataset.delMap) {
          const [fid, sid] = btn.dataset.delMap.split(':');
          await apiFetch(`/api/faculty-subjects/${fid}/${sid}`, { method: 'DELETE' });
          showToast('Mapping removed', 'success');
          await loadAllMasterData();
        } else if (btn.dataset.editLs) {
          const item = state.labSessions.find((ls) => Number(ls.id) === Number(btn.dataset.editLs));
          if (!item) return;
          document.getElementById('ls-id').value = item.id;
          document.getElementById('ls-subject').value = item.subject_id;
          document.getElementById('ls-batch').value = item.batch_id;
          document.getElementById('ls-spw').value = item.sessions_per_week;
          document.getElementById('ls-priority').value = item.priority || '';
          document.getElementById('ls-form-title').textContent = `Edit Lab Session #${item.id}`;
          lsCancel.classList.remove('hidden');
        } else if (btn.dataset.delLs) {
          if (await confirmAction('Delete Lab Session', 'Remove this lab session requirement?')) {
            await apiFetch(`/api/lab-sessions/${btn.dataset.delLs}`, { method: 'DELETE' });
            showToast('Lab session deleted', 'success');
            await loadAllMasterData();
          }
        } else if (btn.dataset.editEx) {
          const item = state.exams.find((ex) => Number(ex.id) === Number(btn.dataset.editEx));
          if (!item) return;
          document.getElementById('ex-id').value = item.id;
          document.getElementById('ex-subject').value = item.subject_id;
          document.getElementById('ex-batch').value = item.batch_id;
          document.getElementById('ex-priority').value = item.priority || '';
          document.getElementById('ex-form-title').textContent = `Edit Exam #${item.id}`;
          exCancel.classList.remove('hidden');
        } else if (btn.dataset.delEx) {
          if (await confirmAction('Delete Exam', 'Remove this practical exam?')) {
            await apiFetch(`/api/exams/${btn.dataset.delEx}`, { method: 'DELETE' });
            showToast('Exam deleted', 'success');
            await loadAllMasterData();
          }
        } else if (btn.dataset.editUser) {
          const item = state.users.find((u) => Number(u.id) === Number(btn.dataset.editUser));
          if (!item) return;
          document.getElementById('user-id').value = item.id;
          document.getElementById('user-name').value = item.name;
          document.getElementById('user-email').value = item.email;
          document.getElementById('user-password').value = '';
          document.getElementById('user-role').value = item.role;
          toggleUserRoleFields();
          document.getElementById('user-faculty-id').value = item.faculty_id || '';
          document.getElementById('user-batch-id').value = item.batch_id || '';
          document.getElementById('user-pw-hint').textContent = '(leave blank to keep current)';
          document.getElementById('user-form-title').textContent = `Edit User: ${item.name}`;
          userCancel.classList.remove('hidden');
        } else if (btn.dataset.delUser) {
          if (await confirmAction('Delete User', 'Are you sure you want to delete this user account?')) {
            await apiFetch(`/api/users/${btn.dataset.delUser}`, { method: 'DELETE' });
            showToast('User account deleted', 'success');
            await loadAllMasterData();
          }
        }
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }
});
