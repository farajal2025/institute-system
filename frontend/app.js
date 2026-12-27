const API_BASE = '/api';
let token = localStorage.getItem('token') || '';
let currentUser = null;

const DAY_LABELS = {
  saturday: 'السبت',
  sunday: 'الأحد',
  monday: 'الاثنين',
  tuesday: 'الثلاثاء',
  wednesday: 'الأربعاء',
  thursday: 'الخميس',
};

function showToast(msg, type = 'success') {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = `toast ${type}`;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 3200);
}

async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'حدث خطأ غير متوقع');
  return data;
}

function applyInstituteSettings(s) {
  const nameAr = s.name_ar || 'اسم المعهد العالي';
  const nameEn = s.name_en || '';
  document.title = nameAr;
  document.getElementById('loginInstituteName').textContent = nameAr;
  document.getElementById('loginInstituteNameEn').textContent = nameEn;
  document.getElementById('sidebarInstituteName').textContent = nameAr;
  document.getElementById('topbarSub').textContent = nameEn;

  const loginLogo = document.getElementById('loginLogo');
  const sidebarLogo = document.getElementById('sidebarLogo');
  if (s.logo_url) {
    loginLogo.innerHTML = `<img src="${s.logo_url}" alt="logo" />`;
    sidebarLogo.innerHTML = `<img src="${s.logo_url}" alt="logo" />`;
  } else {
    loginLogo.textContent = '🎓';
    sidebarLogo.textContent = '🎓';
  }

  document.getElementById('setNameAr').value = s.name_ar || '';
  document.getElementById('setNameEn').value = s.name_en || '';
  document.getElementById('setLogoUrl').value = s.logo_url || '';
  document.getElementById('setPhone').value = s.phone || '';
  document.getElementById('setEmail').value = s.email || '';
  document.getElementById('setAddress').value = s.address || '';
}

async function loadSettings() {
  try {
    const { settings } = await api('/settings');
    applyInstituteSettings(settings);
  } catch (err) {
    console.warn('Could not load settings:', err.message);
  }
}

function renderTable(containerId, headers, rows) {
  const el = document.getElementById(containerId);
  if (!rows.length) {
    el.innerHTML = '<p class="muted">لا توجد بيانات مسجلة بعد.</p>';
    return;
  }
  const thead = `<tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr>`;
  const tbody = rows.map((r) => `<tr>${r.map((c) => `<td>${c ?? '—'}</td>`).join('')}</tr>`).join('');
  el.innerHTML = `<table><thead>${thead}</thead><tbody>${tbody}</tbody></table>`;
}

function fillSelect(id, items, getLabel, placeholder = '') {
  const el = document.getElementById(id);
  const first = placeholder ? `<option value="">${placeholder}</option>` : '';
  el.innerHTML = first + items.map((x) => `<option value="${x.id}">${getLabel(x)}</option>`).join('');
}

async function loadAllData() {
  try {
    const [deptsRes, semsRes, subsRes, stusRes, instsRes, offsRes, roomsRes, schsRes] = await Promise.all([
      api('/departments'),
      api('/semesters'),
      api('/subjects'),
      api('/students'),
      api('/instructors'),
      api('/offerings'),
      api('/schedules/classrooms'),
      api('/schedules'),
    ]);

    const depts = deptsRes.departments || [];
    const sems = semsRes.semesters || [];
    const subs = subsRes.subjects || [];
    const stus = stusRes.students || [];
    const insts = instsRes.instructors || [];
    const offs = offsRes.offerings || [];
    const rooms = roomsRes.classrooms || [];
    const schs = schsRes.schedules || [];

    document.getElementById('statDepts').textContent = depts.length;
    document.getElementById('statSubjects').textContent = subs.length;
    document.getElementById('statStudents').textContent = stus.length;
    document.getElementById('statInstructors').textContent = insts.length;

    fillSelect('specDeptId', depts, (d) => `${d.code} — ${d.name_ar}`);
    fillSelect('subDeptId', depts, (d) => `${d.code} — ${d.name_ar}`);
    fillSelect('stuDeptId', depts, (d) => `${d.code} — ${d.name_ar}`);
    fillSelect('instDeptId', depts, (d) => `${d.code} — ${d.name_ar}`, 'بدون قسم محدد');
    fillSelect('offSemesterId', sems, (s) => s.name_ar);
    fillSelect('offSubjectId', subs, (s) => `${s.code} — ${s.name_ar}`);
    fillSelect('offInstructorId', insts, (i) => i.full_name || i.employee_number, 'بدون أستاذ حالياً (اختياري)');
    fillSelect('schOfferingId', offs, (o) => `${o.subject_code} (${o.section_code}) — ${o.semester_name}`);
    fillSelect('schClassroomId', rooms, (r) => `${r.code} — ${r.name_ar}`, 'بدون قاعة');

    renderTable('departmentsList', ['الرمز', 'اسم القسم', 'التخصصات'], depts.map((d) => [
      d.code,
      d.name_ar,
      (d.specializations || []).map((sp) => sp.name_ar).join('، ') || '—',
    ]));
    renderTable('semestersList', ['السنة', 'النوع', 'الاسم', 'الحالة'], sems.map((s) => [
      s.academic_year,
      s.term === 'fall' ? 'خريف' : 'ربيع',
      s.name_ar,
      s.is_active ? 'نشط' : 'مغلق',
    ]));
    renderTable('subjectsList', ['الرمز', 'اسم المقرر', 'القسم', 'الفصل', 'الوحدات'], subs.map((s) => [
      s.code, s.name_ar, s.department_name, s.semester_number, s.credit_units,
    ]));
    renderTable('studentsList', ['رقم القيد', 'الاسم', 'القسم', 'الفصل', 'الحالة'], stus.map((s) => [
      s.student_number, s.full_name || '—', s.department_name, s.current_semester, s.status,
    ]));
    renderTable('instructorsList', ['الرقم الوظيفي', 'الاسم', 'القسم', 'الدرجة'], insts.map((i) => [
      i.employee_number, i.full_name || '—', i.department_name || '—', i.academic_title || '—',
    ]));
    renderTable('offeringsList', ['الفصل', 'المقرر', 'الشعبة', 'الأستاذ'], offs.map((o) => [
      o.semester_name, `${o.subject_code} — ${o.subject_name}`, o.section_code, o.instructor_name || 'غير مسند',
    ]));
    renderTable('schedulesList', ['اليوم', 'الوقت', 'المقرر', 'القاعة', 'الأستاذ'], schs.map((sc) => [
      DAY_LABELS[sc.day] || sc.day,
      `${sc.start_time.slice(0,5)} - ${sc.end_time.slice(0,5)}`,
      `${sc.subject_code} (${sc.section_code})`,
      sc.classroom_name || '—',
      sc.instructor_name || 'غير مسند',
    ]));
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function enterApp(user) {
  currentUser = user;
  document.getElementById('loginView').classList.add('hidden');
  document.getElementById('appView').classList.remove('hidden');
  document.getElementById('userBadge').textContent = user.fullName || user.full_name || user.email;
  document.getElementById('currentUserRole').textContent = user.role;
  loadAllData();
}

// Navigation
document.querySelectorAll('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav-item').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
    document.getElementById('pageTitle').textContent = btn.textContent;
  });
});

// Login / Logout
document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('loginError');
  errEl.textContent = '';
  try {
    const data = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: document.getElementById('loginEmail').value,
        password: document.getElementById('loginPassword').value,
      }),
    });
    token = data.token;
    localStorage.setItem('token', token);
    enterApp(data.user);
  } catch (err) {
    errEl.textContent = err.message;
  }
});

document.getElementById('logoutBtn').addEventListener('click', () => {
  token = '';
  localStorage.removeItem('token');
  document.getElementById('appView').classList.add('hidden');
  document.getElementById('loginView').classList.remove('hidden');
});

// Forms
document.getElementById('settingsForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const { settings } = await api('/settings', {
      method: 'PUT',
      body: JSON.stringify({
        nameAr: document.getElementById('setNameAr').value,
        nameEn: document.getElementById('setNameEn').value,
        logoUrl: document.getElementById('setLogoUrl').value,
        phone: document.getElementById('setPhone').value,
        email: document.getElementById('setEmail').value,
        address: document.getElementById('setAddress').value,
      }),
    });
    applyInstituteSettings(settings);
    showToast('تم حفظ إعدادات المؤسسة بنجاح');
  } catch (err) {
    showToast(err.message, 'error');
  }
});

document.getElementById('deptForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/departments', {
      method: 'POST',
      body: JSON.stringify({
        code: document.getElementById('deptCode').value,
        nameAr: document.getElementById('deptNameAr').value,
        nameEn: document.getElementById('deptNameEn').value || undefined,
      }),
    });
    e.target.reset();
    showToast('تمت إضافة القسم');
    loadAllData();
  } catch (err) { showToast(err.message, 'error'); }
});

document.getElementById('specForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/departments/specializations', {
      method: 'POST',
      body: JSON.stringify({
        departmentId: document.getElementById('specDeptId').value,
        code: document.getElementById('specCode').value,
        nameAr: document.getElementById('specNameAr').value,
        totalSemesters: Number(document.getElementById('specSemesters').value),
      }),
    });
    e.target.reset();
    showToast('تمت إضافة التخصص');
    loadAllData();
  } catch (err) { showToast(err.message, 'error'); }
});

document.getElementById('semesterForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/semesters', {
      method: 'POST',
      body: JSON.stringify({
        academicYear: document.getElementById('semYear').value,
        term: document.getElementById('semTerm').value,
        nameAr: document.getElementById('semNameAr').value,
        startDate: document.getElementById('semStart').value,
        endDate: document.getElementById('semEnd').value,
      }),
    });
    e.target.reset();
    showToast('تمت إضافة الفصل الدراسي');
    loadAllData();
  } catch (err) { showToast(err.message, 'error'); }
});

document.getElementById('subjectForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/subjects', {
      method: 'POST',
      body: JSON.stringify({
        code: document.getElementById('subCode').value,
        nameAr: document.getElementById('subNameAr').value,
        departmentId: document.getElementById('subDeptId').value,
        semesterNumber: Number(document.getElementById('subSemNum').value),
        creditUnits: Number(document.getElementById('subUnits').value),
      }),
    });
    e.target.reset();
    showToast('تمت إضافة المقرر');
    loadAllData();
  } catch (err) { showToast(err.message, 'error'); }
});

document.getElementById('studentForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/students', {
      method: 'POST',
      body: JSON.stringify({
        studentNumber: document.getElementById('stuNumber').value,
        departmentId: document.getElementById('stuDeptId').value,
        currentSemester: Number(document.getElementById('stuSemester').value),
        admissionYear: Number(document.getElementById('stuYear').value),
      }),
    });
    e.target.reset();
    showToast('تم تسجيل الطالب');
    loadAllData();
  } catch (err) { showToast(err.message, 'error'); }
});

document.getElementById('instructorForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/instructors', {
      method: 'POST',
      body: JSON.stringify({
        employeeNumber: document.getElementById('instNumber').value,
        departmentId: document.getElementById('instDeptId').value || null,
        academicTitle: document.getElementById('instTitle').value || undefined,
        specialty: document.getElementById('instSpecialty').value || undefined,
      }),
    });
    e.target.reset();
    showToast('تمت إضافة عضو هيئة التدريس');
    loadAllData();
  } catch (err) { showToast(err.message, 'error'); }
});

document.getElementById('offeringForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/offerings', {
      method: 'POST',
      body: JSON.stringify({
        semesterId: document.getElementById('offSemesterId').value,
        subjectId: document.getElementById('offSubjectId').value,
        sectionCode: document.getElementById('offSection').value,
        instructorId: document.getElementById('offInstructorId').value || null,
        capacity: Number(document.getElementById('offCapacity').value),
      }),
    });
    showToast('تم طرح المقرر بنجاح');
    loadAllData();
  } catch (err) { showToast(err.message, 'error'); }
});

document.getElementById('classroomForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/schedules/classrooms', {
      method: 'POST',
      body: JSON.stringify({
        code: document.getElementById('roomCode').value,
        nameAr: document.getElementById('roomName').value,
        capacity: Number(document.getElementById('roomCap').value),
        roomType: document.getElementById('roomType').value,
      }),
    });
    e.target.reset();
    showToast('تمت إضافة القاعة');
    loadAllData();
  } catch (err) { showToast(err.message, 'error'); }
});

document.getElementById('scheduleForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/schedules', {
      method: 'POST',
      body: JSON.stringify({
        offeringId: document.getElementById('schOfferingId').value,
        classroomId: document.getElementById('schClassroomId').value || null,
        day: document.getElementById('schDay').value,
        startTime: document.getElementById('schStart').value,
        endTime: document.getElementById('schEnd').value,
      }),
    });
    showToast('تمت إضافة الموعد في الجدول');
    loadAllData();
  } catch (err) { showToast(err.message, 'error'); }
});

// Init
(async () => {
  await loadSettings();
  if (token) {
    try {
      const { user } = await api('/auth/me');
      enterApp(user);
    } catch {
      token = '';
      localStorage.removeItem('token');
    }
  }
})();
