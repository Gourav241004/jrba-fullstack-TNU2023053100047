const API = `http://${window.location.hostname || 'localhost'}:5000/api`;
let technicians = [];
let studentComplaints = [];
let progressReturnFocus = null;
let activeProgressComplaintId = null;
let studentRefreshTimer = null;
let studentRefreshBusy = false;
let currentUser = null;
let currentView = 'landing';

function transitionView(view, update) {
  if (view === currentView) {
    update();
    return null;
  }

  currentView = view;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    update();
    return null;
  }

  if (typeof document.startViewTransition === 'function') {
    return document.startViewTransition(update);
  }

  update();
  const activeView = document.querySelector(
    '#landingView:not(.hidden), #loginView:not(.hidden), #dashboardView:not(.hidden)'
  );
  if (activeView && typeof activeView.animate === 'function') {
    activeView.animate(
      [
        { opacity: 0, transform: 'translateY(12px) scale(0.99)' },
        { opacity: 1, transform: 'translateY(0) scale(1)' }
      ],
      { duration: 440, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
    );
  }
  return null;
}

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      ...(options.headers || {}),
      ...(options.body ? { 'Content-Type': 'application/json' } : {})
    }
  });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error || `Request failed (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return data;
}

function escapeHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

function showLanding(message = '') {
  stopStudentRefresh();
  currentUser = null;
  studentComplaints = [];
  progressReturnFocus = null;
  activeProgressComplaintId = null;
  document.getElementById('studentTableBody').innerHTML = '';
  transitionView('landing', () => {
    document.title = 'Hostel Complaint Portal';
    document.body.classList.remove('login-page', 'dashboard-page');
    document.body.classList.add('landing-page');
    document.getElementById('appMain').className = 'landing-main';
    document.getElementById('landingHeader').classList.remove('hidden');
    document.getElementById('appHeader').classList.add('hidden');
    document.getElementById('landingView').classList.remove('hidden');
    document.getElementById('loginView').classList.add('hidden');
    document.getElementById('dashboardView').classList.add('hidden');
    const error = document.getElementById('homeError');
    error.textContent = message;
    error.hidden = !message;
  });
}

function showLogin(message = '') {
  stopStudentRefresh();
  currentUser = null;
  studentComplaints = [];
  progressReturnFocus = null;
  activeProgressComplaintId = null;
  document.getElementById('studentTableBody').innerHTML = '';
  transitionView('login', () => {
    document.title = 'Sign in | Hostel Complaint Portal';
    document.body.classList.remove('landing-page', 'dashboard-page');
    document.body.classList.add('login-page');
    document.getElementById('appMain').className = 'login-main';
    document.getElementById('landingHeader').classList.add('hidden');
    document.getElementById('appHeader').classList.add('hidden');
    document.getElementById('landingView').classList.add('hidden');
    document.getElementById('dashboardView').classList.add('hidden');
    document.getElementById('loginView').classList.remove('hidden');
    document.getElementById('homeError').hidden = true;
    const error = document.getElementById('loginError');
    error.textContent = message;
    error.hidden = !message;
  });
}

async function showDashboard(user) {
  stopStudentRefresh();
  currentUser = user;
  activeProgressComplaintId = null;
  const transition = transitionView('dashboard', () => {
    document.title = 'Dashboard | Hostel Complaint Portal';
    document.body.classList.remove('login-page', 'landing-page');
    document.body.classList.add('dashboard-page');
    document.getElementById('appMain').className = 'dashboard-main';
    document.getElementById('landingHeader').classList.add('hidden');
    document.getElementById('landingView').classList.add('hidden');
    document.getElementById('loginView').classList.add('hidden');
    document.getElementById('homeError').hidden = true;
    document.getElementById('appHeader').classList.remove('hidden');
    document.getElementById('dashboardView').classList.remove('hidden');
    document.getElementById('activeUser').textContent = `${user.name} · ${user.role}`;

    document.getElementById('studentView').classList.toggle('hidden', user.role !== 'student');
    document.getElementById('wardenView').classList.toggle('hidden', user.role !== 'warden');
    document.getElementById('technicianView').classList.toggle('hidden', user.role !== 'technician');
    document.getElementById('studentDashboardContent').classList.remove('hidden');
    document.getElementById('complaintProgressView').classList.add('hidden');

    const error = document.getElementById('dashboardError');
    error.textContent = '';
    error.hidden = true;
  });
  if (transition) await transition.updateCallbackDone;

  try {
    if (user.role === 'student') {
      document.getElementById('roomNumber').value = user.room_number || '';
      await loadStudentComplaints();
      startStudentRefresh();
    } else if (user.role === 'warden') {
      await loadWardenComplaints();
    } else if (user.role === 'technician') {
      await loadTechComplaints();
    }
  } catch (requestError) {
    if (requestError.status === 401) {
      showLogin('Your session expired. Please sign in again.');
      return;
    }
    showDashboardError(requestError.message);
  }
}

function showDashboardError(message) {
  const error = document.getElementById('dashboardError');
  error.textContent = message;
  error.hidden = false;
}

function stopStudentRefresh() {
  if (studentRefreshTimer !== null) {
    window.clearInterval(studentRefreshTimer);
    studentRefreshTimer = null;
  }
}

function startStudentRefresh() {
  stopStudentRefresh();
  studentRefreshTimer = window.setInterval(refreshStudentComplaints, 5000);
}

async function refreshStudentComplaints() {
  if (studentRefreshBusy || !currentUser || currentUser.role !== 'student' || document.hidden) return;

  const refreshingUserId = currentUser.id;
  studentRefreshBusy = true;
  try {
    await loadStudentComplaints();
    if (!currentUser || currentUser.id !== refreshingUserId) return;
    const error = document.getElementById('dashboardError');
    if (error.textContent.indexOf('Could not refresh complaints:') === 0) {
      error.textContent = '';
      error.hidden = true;
    }
  } catch (error) {
    if (!currentUser || currentUser.id !== refreshingUserId) return;
    if (error.status === 401) {
      showLogin('Your session expired. Please sign in again.');
      return;
    }
    showDashboardError(`Could not refresh complaints: ${error.message}`);
  } finally {
    studentRefreshBusy = false;
  }
}

async function init() {
  try {
    const { user } = await apiRequest('/auth/me');
    await showDashboard(user);
  } catch (error) {
    showLanding(error.status === 401 ? '' : `Could not connect to the server: ${error.message}`);
  }
}

document.getElementById('navSignIn').addEventListener('click', () => showLogin());
document.getElementById('heroSignIn').addEventListener('click', () => showLogin());
document.getElementById('backHome').addEventListener('click', () => showLanding());

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshStudentComplaints();
});
window.addEventListener('focus', refreshStudentComplaints);

document.getElementById('studentTableBody').addEventListener('click', event => {
  const button = event.target.closest('.progress-button');
  if (button) openComplaintProgress(Number(button.dataset.complaintId), button);
});

document.getElementById('backToComplaints').addEventListener('click', () => {
  activeProgressComplaintId = null;
  transitionView('dashboard', () => {
    document.getElementById('complaintProgressView').classList.add('hidden');
    document.getElementById('studentDashboardContent').classList.remove('hidden');
    if (progressReturnFocus && progressReturnFocus.isConnected) progressReturnFocus.focus();
  });
});

document.getElementById('techTableBody').addEventListener('change', event => {
  const select = event.target.closest('.tech-status-select');
  if (!select) return;
  const complaintId = select.id.slice('status-'.length);
  const saveButton = document.getElementById(`save-status-${complaintId}`);
  if (saveButton) saveButton.disabled = select.value === 'Assigned';
});

document.getElementById('loginForm').addEventListener('submit', async event => {
  event.preventDefault();
  const button = document.getElementById('loginButton');
  button.disabled = true;
  button.textContent = 'Signing in...';

  try {
    const { user } = await apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: document.getElementById('email').value,
        password: document.getElementById('password').value
      })
    });
    document.getElementById('password').value = '';
    await showDashboard(user);
  } catch (error) {
    showLogin(error.message);
  } finally {
    button.disabled = false;
    button.textContent = 'Sign in';
  }
});

document.getElementById('logoutButton').addEventListener('click', async () => {
  try {
    await apiRequest('/auth/logout', { method: 'POST' });
    document.getElementById('password').value = '';
    showLanding();
  } catch (error) {
    showDashboardError(error.message);
  }
});

document.getElementById('complaintForm').addEventListener('submit', async event => {
  event.preventDefault();
  try {
    await apiRequest('/complaints', {
      method: 'POST',
      body: JSON.stringify({
        room_number: document.getElementById('roomNumber').value,
        category: document.getElementById('category').value,
        description: document.getElementById('description').value
      })
    });
    document.getElementById('description').value = '';
    await loadStudentComplaints();
  } catch (error) {
    showDashboardError(error.message);
  }
});

async function loadStudentComplaints() {
  const requestedByUserId = currentUser && currentUser.id;
  const data = await apiRequest('/complaints');
  if (!currentUser || currentUser.role !== 'student' || currentUser.id !== requestedByUserId) return;
  const complaintsChanged = JSON.stringify(data) !== JSON.stringify(studentComplaints);
  studentComplaints = data;
  if (!complaintsChanged) return;

  document.getElementById('studentTableBody').innerHTML = data.map(complaint => `
    <tr>
      <td>#${complaint.id}</td>
      <td>${escapeHtml(complaint.room_number)}</td>
      <td>${escapeHtml(complaint.category)}</td>
      <td>${escapeHtml(complaint.description)}</td>
      <td><span class="badge ${escapeHtml(complaint.status)}">${escapeHtml(complaint.status)}</span></td>
      <td>${escapeHtml(complaint.remarks || '-')}</td>
      <td class="progress-column">
        <button
          class="progress-button"
          type="button"
          data-complaint-id="${escapeHtml(complaint.id)}"
          aria-label="View progress for complaint #${escapeHtml(complaint.id)}"
          title="View progress"
        ><span aria-hidden="true">→</span></button>
      </td>
    </tr>
  `).join('');

  if (activeProgressComplaintId !== null
      && !document.getElementById('complaintProgressView').classList.contains('hidden')) {
    progressReturnFocus = document.querySelector(
      `.progress-button[data-complaint-id="${activeProgressComplaintId}"]`
    );
    openComplaintProgress(activeProgressComplaintId, progressReturnFocus, true);
  }
}

function formatProgressTimestamp(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return {
    label: new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date),
    dateTime: date.toISOString()
  };
}

function openComplaintProgress(complaintId, triggerButton, updateOnly = false) {
  const complaint = studentComplaints.find(item => Number(item.id) === complaintId);
  if (!complaint) {
    showDashboardError('Could not find that complaint. Refresh the list and try again.');
    return;
  }
  if (!updateOnly) {
    progressReturnFocus = triggerButton;
    activeProgressComplaintId = complaintId;
  }

  const stages = ['Pending', 'Assigned', 'In Progress', 'Resolved'];
  const statusIndex = Math.max(0, stages.indexOf(complaint.status));
  const currentStepIndex = statusIndex === 0 ? 1 : statusIndex;
  const steps = [
    {
      title: 'Complaint submitted',
      description: complaint.description,
      timestamp: formatProgressTimestamp(complaint.created_at)
    },
    {
      title: statusIndex === 0 ? 'Awaiting technician assignment' : 'Technician assigned',
      description: statusIndex === 0
        ? 'Your complaint is waiting for a technician to be assigned.'
        : complaint.technician_name
          ? `${complaint.technician_name} has been assigned to your complaint.`
          : 'A technician has been assigned to your complaint.',
      timestamp: statusIndex === 1 ? formatProgressTimestamp(complaint.updated_at) : null
    },
    {
      title: 'Work in progress',
      description: 'The technician is working on the reported issue.',
      timestamp: statusIndex === 2 ? formatProgressTimestamp(complaint.updated_at) : null
    },
    {
      title: 'Resolved',
      description: complaint.status === 'Resolved'
        ? (complaint.remarks || 'The complaint has been resolved.')
        : 'The resolution will appear here once the work is complete.',
      timestamp: statusIndex === 3 ? formatProgressTimestamp(complaint.updated_at) : null
    }
  ];

  document.getElementById('progressTitle').textContent = `Complaint #${complaint.id}`;
  document.getElementById('progressSummary').textContent =
    `${complaint.category} · Room ${complaint.room_number} · ${complaint.status}`;
  document.getElementById('progressTimeline').innerHTML = steps.map((step, index) => {
    const isComplete = index === 0 || index < currentStepIndex || statusIndex === 3;
    const isCurrent = index === currentStepIndex && statusIndex !== 3;
    const classes = ['progress-step'];
    if (isComplete) classes.push('is-complete');
    if (isCurrent) classes.push('is-current');
    const timestamp = step.timestamp
      ? `<time class="progress-step-time" datetime="${escapeHtml(step.timestamp.dateTime)}">${escapeHtml(step.timestamp.label)}</time>`
      : '';
    const latestUpdate = statusIndex !== 3 && index === currentStepIndex && complaint.remarks
      ? `<p class="progress-step-update">Latest update: ${escapeHtml(complaint.remarks)}</p>`
      : '';
    const currentAttribute = isCurrent ? ' aria-current="step"' : '';
    return `
      <li class="${classes.join(' ')}"${currentAttribute}>
        <div class="progress-step-heading">
          <h3>${escapeHtml(step.title)}</h3>
          ${timestamp}
        </div>
        <p class="progress-step-description">${escapeHtml(step.description)}</p>
        ${latestUpdate}
      </li>
    `;
  }).join('');

  if (updateOnly) return;
  transitionView('complaint-progress', () => {
    document.getElementById('studentDashboardContent').classList.add('hidden');
    document.getElementById('complaintProgressView').classList.remove('hidden');
    document.getElementById('backToComplaints').focus();
  });
}

async function loadWardenComplaints() {
  const [complaints, users] = await Promise.all([
    apiRequest('/complaints'),
    apiRequest('/users?role=technician')
  ]);
  technicians = users;
  document.getElementById('wardenTableBody').innerHTML = complaints.map(complaint => {
    const assignmentControl = complaint.status === 'Resolved'
      ? '<span class="assignment-locked">Resolved — assignment locked</span>'
      : `
        <select id="tech-${complaint.id}" aria-label="Technician for complaint ${complaint.id}">
          <option value="">-- Select --</option>
          ${technicians.map(technician => `
            <option value="${technician.id}" ${Number(complaint.technician_id) === technician.id ? 'selected' : ''}>
              ${escapeHtml(technician.name)}
            </option>
          `).join('')}
        </select>
        <button
          type="button"
          title="${complaint.status === 'In Progress' ? 'Reassigning resets status to Assigned.' : 'Assign a technician.'}"
          onclick="assignTech(${complaint.id})"
        >${complaint.technician_id ? 'Reassign' : 'Assign'}</button>
      `;
    return `
      <tr>
        <td>#${complaint.id}</td>
        <td>${escapeHtml(complaint.student_name)}</td>
        <td>${escapeHtml(complaint.room_number)}</td>
        <td>${escapeHtml(complaint.category)}</td>
        <td>${escapeHtml(complaint.description)}</td>
        <td><span class="badge ${escapeHtml(complaint.status)}">${escapeHtml(complaint.status)}</span></td>
        <td>${assignmentControl}</td>
      </tr>
    `;
  }).join('');
}

async function assignTech(id) {
  const techId = document.getElementById(`tech-${id}`).value;
  if (!techId) {
    showDashboardError('Select a technician first.');
    return;
  }
  try {
    await apiRequest(`/complaints/${id}/assign`, {
      method: 'PATCH',
      body: JSON.stringify({ technician_id: Number(techId) })
    });
    await loadWardenComplaints();
  } catch (error) {
    showDashboardError(error.message);
  }
}

async function loadTechComplaints() {
  const data = await apiRequest('/complaints');
  document.getElementById('techTableBody').innerHTML = data.map(complaint => {
    const statusControl = complaint.status === 'Resolved'
      ? `<span class="badge ${escapeHtml(complaint.status)}">Resolved</span>`
      : `
        <select id="status-${complaint.id}" class="tech-status-select" aria-label="Next status for complaint ${complaint.id}">
          ${complaint.status === 'Assigned' ? '<option value="Assigned" selected disabled>Assigned</option>' : ''}
          ${['In Progress', 'Resolved'].map(status => `
            <option value="${status}" ${complaint.status === status ? 'selected' : ''}>${status}</option>
          `).join('')}
        </select>
      `;
    const updateControl = complaint.status === 'Resolved'
      ? escapeHtml(complaint.remarks || '-')
      : `
        <input type="text" id="rem-${complaint.id}" value="${escapeHtml(complaint.remarks || '')}" placeholder="Add remark" />
        <button
          id="save-status-${complaint.id}"
          type="button"
          onclick="updateStatus(${complaint.id})"
          ${complaint.status === 'Assigned' ? 'disabled' : ''}
        >Save</button>
      `;
    return `
      <tr>
        <td>#${complaint.id}</td>
        <td>${escapeHtml(complaint.room_number)}</td>
        <td>${escapeHtml(complaint.category)}</td>
        <td>${escapeHtml(complaint.description)}</td>
        <td>${statusControl}</td>
        <td>${updateControl}</td>
      </tr>
    `;
  }).join('');
}

async function updateStatus(id) {
  const status = document.getElementById(`status-${id}`).value;
  if (!['In Progress', 'Resolved'].includes(status)) {
    showDashboardError('Choose In Progress or Resolved before saving.');
    return;
  }

  try {
    await apiRequest(`/complaints/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({
        status,
        remarks: document.getElementById(`rem-${id}`).value
      })
    });
    await loadTechComplaints();
  } catch (error) {
    showDashboardError(error.message);
  }
}

init();
