document.addEventListener('DOMContentLoaded', () => {
  const state = {
    timeSlots: [],
    workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    availOpen: false
  };

  initDashboard({
    expectedRoles: ['LAB_INCHARGE'],
    onReady: async () => {
      const [slotData, myLabsData] = await Promise.all([
        apiFetch('/api/time-slots'),
        apiFetch('/api/labs/mine')
      ]);
      state.timeSlots = slotData.timeSlots;
      state.workingDays = slotData.workingDays;

      populateSelectOptions(
        document.getElementById('li-lab-select'),
        myLabsData.labs,
        (l) => `${l.name} (Cap: ${l.capacity})`
      );

      bindEvents();
      await Promise.all([
        loadMyLabUsage(),
        loadMyDuties(),
        loadExamAvailability(),
        loadApprovedLabTimetable(),
        loadApprovedExamTimetable()
      ]);
    }
  });

  async function loadMyLabUsage() {
    const labId = document.getElementById('li-lab-select').value;
    const container = document.getElementById('li-lab-usage-container');
    if (!labId) {
      container.innerHTML = '<div class="empty-state">You are not currently assigned as in-charge of any laboratory.</div>';
      return;
    }
    const plan = await apiFetch(`/api/lab-usage/${labId}`);
    renderLabUsagePlan(container, plan, state.timeSlots, state.workingDays);
  }

  async function loadMyDuties() {
    const data = await apiFetch('/api/my-duties');
    renderVersionMeta(
      document.getElementById('li-lab-duties-meta'),
      data.labVersion,
      'No approved schedule is available yet'
    );
    renderLabTimetableGrid(
      document.getElementById('li-lab-duties-grid'),
      data.labDuties,
      state.timeSlots,
      state.workingDays,
      data.labVersion ? 'You have no assigned lab sessions in the approved timetable.' : 'No approved schedule is available yet'
    );

    renderVersionMeta(
      document.getElementById('li-exam-duties-meta'),
      data.examVersion,
      'No approved schedule is available yet'
    );
    renderExamTimetableTable(
      document.getElementById('li-exam-duties-table'),
      data.examDuties,
      data.examVersion ? 'You have no assigned practical exam duties in the approved timetable.' : 'No approved schedule is available yet'
    );
  }

  async function loadExamAvailability() {
    const data = await apiFetch('/api/availability/exam/me');
    state.availOpen = data.exam_availability_status === 'OPEN';

    document.getElementById('li-avail-period').textContent =
      `Exam Period: ${data.exam_start_date} to ${data.exam_end_date} (Weekdays only) — Status: ${data.exam_availability_status}`;

    const banner = document.getElementById('li-avail-banner');
    const saveBtn = document.getElementById('li-avail-save');
    banner.classList.toggle('hidden', state.availOpen);
    saveBtn.disabled = !state.availOpen;
    saveBtn.classList.toggle('hidden', !state.availOpen);

    const grid = document.getElementById('li-avail-grid');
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
                <input type="checkbox" class="li-exam-cb" data-date="${escapeHtml(dateStr)}" data-slot="${slot.id}" ${checked} ${disabled}>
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
    document.querySelectorAll('.li-exam-cb:checked').forEach((cb) => {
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
    const batchEl = document.getElementById('li-lab-filter-batch');
    const facEl = document.getElementById('li-lab-filter-faculty');
    const labEl = document.getElementById('li-lab-filter-lab');

    const params = new URLSearchParams({ version: 'approved' });
    if (batchEl.value) params.set('batch', batchEl.value);
    if (facEl.value) params.set('faculty', facEl.value);
    if (labEl.value) params.set('lab', labEl.value);

    const data = await apiFetch(`/api/timetables/lab?${params.toString()}`);
    populateSelectOptions(batchEl, data.filters.batches, (b) => b.name, 'All Batches');
    populateSelectOptions(facEl, data.filters.faculty, (f) => f.name, 'All Faculty');
    populateSelectOptions(labEl, data.filters.labs, (l) => l.name, 'All Labs');

    renderVersionMeta(document.getElementById('li-lab-meta'), data.version, data.message);
    renderLabTimetableGrid(
      document.getElementById('li-lab-grid'),
      data.entries,
      state.timeSlots,
      state.workingDays,
      data.message || 'No entries match the selected filters.'
    );
  }

  async function loadApprovedExamTimetable() {
    const batchEl = document.getElementById('li-exam-filter-batch');
    const facEl = document.getElementById('li-exam-filter-faculty');
    const labEl = document.getElementById('li-exam-filter-lab');

    const params = new URLSearchParams({ version: 'approved' });
    if (batchEl.value) params.set('batch', batchEl.value);
    if (facEl.value) params.set('faculty', facEl.value);
    if (labEl.value) params.set('lab', labEl.value);

    const data = await apiFetch(`/api/timetables/exam?${params.toString()}`);
    populateSelectOptions(batchEl, data.filters.batches, (b) => b.name, 'All Batches');
    populateSelectOptions(facEl, data.filters.faculty, (f) => f.name, 'All Examiners');
    populateSelectOptions(labEl, data.filters.labs, (l) => l.name, 'All Labs');

    renderVersionMeta(document.getElementById('li-exam-meta'), data.version, data.message);
    renderExamTimetableTable(
      document.getElementById('li-exam-table'),
      data.entries,
      data.message || 'No exam entries match the selected filters.'
    );
  }

  function bindEvents() {
    document.getElementById('li-lab-select').addEventListener('change', loadMyLabUsage);
    document.getElementById('li-lab-usage-refresh').addEventListener('click', loadMyLabUsage);

    document.getElementById('li-duties-refresh').addEventListener('click', loadMyDuties);
    document.getElementById('li-avail-save').addEventListener('click', saveExamAvailability);

    ['li-lab-filter-batch', 'li-lab-filter-faculty', 'li-lab-filter-lab'].forEach((id) => {
      document.getElementById(id).addEventListener('change', loadApprovedLabTimetable);
    });
    document.getElementById('li-lab-refresh').addEventListener('click', loadApprovedLabTimetable);

    ['li-exam-filter-batch', 'li-exam-filter-faculty', 'li-exam-filter-lab'].forEach((id) => {
      document.getElementById(id).addEventListener('change', loadApprovedExamTimetable);
    });
    document.getElementById('li-exam-refresh').addEventListener('click', loadApprovedExamTimetable);
  }
});
