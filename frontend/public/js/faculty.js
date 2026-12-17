document.addEventListener('DOMContentLoaded', () => {
  const state = {
    timeSlots: [],
    workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    availOpen: false
  };

  initDashboard({
    expectedRoles: ['FACULTY'],
    onReady: async () => {
      const slotData = await apiFetch('/api/time-slots');
      state.timeSlots = slotData.timeSlots;
      state.workingDays = slotData.workingDays;

      bindEvents();
      await Promise.all([
        loadMyDuties(),
        loadExamAvailability(),
        loadApprovedLabTimetable(),
        loadApprovedExamTimetable()
      ]);
    }
  });

  async function loadMyDuties() {
    const data = await apiFetch('/api/my-duties');
    renderVersionMeta(
      document.getElementById('fac-lab-duties-meta'),
      data.labVersion,
      'No approved schedule is available yet'
    );
    renderLabTimetableGrid(
      document.getElementById('fac-lab-duties-grid'),
      data.labDuties,
      state.timeSlots,
      state.workingDays,
      data.labVersion ? 'You have no assigned lab sessions in the approved timetable.' : 'No approved schedule is available yet'
    );

    renderVersionMeta(
      document.getElementById('fac-exam-duties-meta'),
      data.examVersion,
      'No approved schedule is available yet'
    );
    renderExamTimetableTable(
      document.getElementById('fac-exam-duties-table'),
      data.examDuties,
      data.examVersion ? 'You have no assigned practical exam duties in the approved timetable.' : 'No approved schedule is available yet'
    );
  }

  async function loadExamAvailability() {
    const data = await apiFetch('/api/availability/exam/me');
    state.availOpen = data.exam_availability_status === 'OPEN';

    document.getElementById('fac-avail-period').textContent =
      `Exam Period: ${data.exam_start_date} to ${data.exam_end_date} (Weekdays only) — Status: ${data.exam_availability_status}`;

    const banner = document.getElementById('fac-avail-banner');
    const saveBtn = document.getElementById('fac-avail-save');
    banner.classList.toggle('hidden', state.availOpen);
    saveBtn.disabled = !state.availOpen;
    saveBtn.classList.toggle('hidden', !state.availOpen);

    const grid = document.getElementById('fac-avail-grid');
    if (!data.dates || data.dates.length === 0) {
      grid.innerHTML = '<div class="empty-state">No exam weekdays configured.</div>';
      return;
    }

    const selected = new Set(data.slots.map((s) => `${s.exam_date}|${s.slot_id}`));
    const headers = data.dates.map((d) => `<th>${escapeHtml(d)}</th>`).join('');
    const rows = data.timeSlots
      .map((slot) => {
        const cells = data.dates
          .map((dateStr) => {
            const checked = selected.has(`${dateStr}|${slot.id}`) ? 'checked' : '';
            const disabled = state.availOpen ? '' : 'disabled';
            return `
              <td class="avail-cell">
                <input type="checkbox" class="fac-exam-cb" data-date="${escapeHtml(dateStr)}" data-slot="${slot.id}" ${checked} ${disabled}>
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

    grid.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Time Slot</th>${headers}</tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  }

  async function saveExamAvailability() {
    if (!state.availOpen) return;
    const slots = [];
    document.querySelectorAll('.fac-exam-cb:checked').forEach((cb) => {
      slots.push({ exam_date: cb.dataset.date, slot_id: Number(cb.dataset.slot) });
    });

    try {
      await apiFetch('/api/availability/exam/me', {
        method: 'PUT',
        body: JSON.stringify({ slots })
      });
      showToast('Exam availability saved', 'success');
    } catch (err) {
      showToast(err.message, 'error');
      await loadExamAvailability();
    }
  }

  async function loadApprovedLabTimetable() {
    const batchEl = document.getElementById('fac-lab-filter-batch');
    const facEl = document.getElementById('fac-lab-filter-faculty');
    const labEl = document.getElementById('fac-lab-filter-lab');

    const params = new URLSearchParams({ version: 'approved' });
    if (batchEl.value) params.set('batch', batchEl.value);
    if (facEl.value) params.set('faculty', facEl.value);
    if (labEl.value) params.set('lab', labEl.value);

    const data = await apiFetch(`/api/timetables/lab?${params.toString()}`);
    populateSelectOptions(batchEl, data.filters.batches, (b) => b.name, 'All Batches');
    populateSelectOptions(facEl, data.filters.faculty, (f) => f.name, 'All Faculty');
    populateSelectOptions(labEl, data.filters.labs, (l) => l.name, 'All Labs');

    renderVersionMeta(document.getElementById('fac-lab-meta'), data.version, data.message);
    renderLabTimetableGrid(
      document.getElementById('fac-lab-grid'),
      data.entries,
      state.timeSlots,
      state.workingDays,
      data.message || 'No entries match the selected filters.'
    );
  }

  async function loadApprovedExamTimetable() {
    const batchEl = document.getElementById('fac-exam-filter-batch');
    const facEl = document.getElementById('fac-exam-filter-faculty');
    const labEl = document.getElementById('fac-exam-filter-lab');

    const params = new URLSearchParams({ version: 'approved' });
    if (batchEl.value) params.set('batch', batchEl.value);
    if (facEl.value) params.set('faculty', facEl.value);
    if (labEl.value) params.set('lab', labEl.value);

    const data = await apiFetch(`/api/timetables/exam?${params.toString()}`);
    populateSelectOptions(batchEl, data.filters.batches, (b) => b.name, 'All Batches');
    populateSelectOptions(facEl, data.filters.faculty, (f) => f.name, 'All Examiners');
    populateSelectOptions(labEl, data.filters.labs, (l) => l.name, 'All Labs');

    renderVersionMeta(document.getElementById('fac-exam-meta'), data.version, data.message);
    renderExamTimetableTable(
      document.getElementById('fac-exam-table'),
      data.entries,
      data.message || 'No exam entries match the selected filters.'
    );
  }

  function bindEvents() {
    document.getElementById('fac-duties-refresh').addEventListener('click', loadMyDuties);
    document.getElementById('fac-avail-save').addEventListener('click', saveExamAvailability);

    ['fac-lab-filter-batch', 'fac-lab-filter-faculty', 'fac-lab-filter-lab'].forEach((id) => {
      document.getElementById(id).addEventListener('change', loadApprovedLabTimetable);
    });
    document.getElementById('fac-lab-refresh').addEventListener('click', loadApprovedLabTimetable);

    ['fac-exam-filter-batch', 'fac-exam-filter-faculty', 'fac-exam-filter-lab'].forEach((id) => {
      document.getElementById(id).addEventListener('change', loadApprovedExamTimetable);
    });
    document.getElementById('fac-exam-refresh').addEventListener('click', loadApprovedExamTimetable);
  }
});
