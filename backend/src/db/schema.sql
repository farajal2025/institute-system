-- Institute Management System (Higher Institute) — PostgreSQL 16 Schema
-- الفصول الدراسية: خريف (fall) وربيع (spring) فقط

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Enums
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('admin', 'registrar', 'head_of_department', 'instructor', 'student');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE semester_term AS ENUM ('fall', 'spring');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE student_status AS ENUM ('active', 'suspended', 'graduated', 'withdrawn');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE enrollment_status AS ENUM ('enrolled', 'dropped', 'completed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE attendance_status AS ENUM ('present', 'absent', 'excused', 'late');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE day_of_week AS ENUM ('saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 1) Users & Auth
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(150) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  full_name VARCHAR(150) NOT NULL,
  phone VARCHAR(30),
  role user_role NOT NULL DEFAULT 'student',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2) Departments (الأقسام العلمية — مرونة كاملة للإضافة والتعديل والتعطيل)
CREATE TABLE IF NOT EXISTS departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(20) UNIQUE NOT NULL,
  name_ar VARCHAR(150) NOT NULL,
  name_en VARCHAR(150),
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3) Specializations (التخصصات التابعة لكل قسم — مرونة كاملة للإدارة)
CREATE TABLE IF NOT EXISTS specializations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id UUID NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  code VARCHAR(30) UNIQUE NOT NULL,
  name_ar VARCHAR(150) NOT NULL,
  name_en VARCHAR(150),
  total_semesters SMALLINT NOT NULL DEFAULT 6 CHECK (total_semesters BETWEEN 1 AND 12),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4) Semesters (فصلان دراسيان فقط في السنة: خريف وربيع)
CREATE TABLE IF NOT EXISTS semesters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year VARCHAR(9) NOT NULL, -- مثال: '2026-2027'
  term semester_term NOT NULL,       -- 'fall' أو 'spring' فقط
  name_ar VARCHAR(100) NOT NULL,     -- مثال: 'خريف 2026-2027'
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_semester_year_term UNIQUE (academic_year, term),
  CONSTRAINT chk_semester_dates CHECK (end_date > start_date)
);

-- 5) Instructors (أعضاء هيئة التدريس)
CREATE TABLE IF NOT EXISTS instructors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  employee_number VARCHAR(40) UNIQUE NOT NULL,
  department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
  academic_title VARCHAR(80), -- مثال: محاضر، أستاذ مساعد، ...
  specialty VARCHAR(150),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6) Students (الطلبة)
CREATE TABLE IF NOT EXISTS students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  student_number VARCHAR(40) UNIQUE NOT NULL, -- رقم القيد
  department_id UUID NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  specialization_id UUID REFERENCES specializations(id) ON DELETE SET NULL,
  current_semester SMALLINT NOT NULL DEFAULT 1 CHECK (current_semester BETWEEN 1 AND 12),
  admission_year SMALLINT,
  status student_status NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7) Subjects / Courses (المقررات الدراسية — مرتبطة بالفصل والقسم/التخصص، وليست مرتبطة بأستاذ بشكل دائم)
CREATE TABLE IF NOT EXISTS subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(30) UNIQUE NOT NULL,
  name_ar VARCHAR(150) NOT NULL,
  name_en VARCHAR(150),
  department_id UUID NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  specialization_id UUID REFERENCES specializations(id) ON DELETE SET NULL,
  semester_number SMALLINT NOT NULL CHECK (semester_number BETWEEN 1 AND 12), -- رقم الفصل في الخطة الدراسية
  credit_units SMALLINT NOT NULL DEFAULT 3 CHECK (credit_units BETWEEN 1 AND 10),
  prerequisite_id UUID REFERENCES subjects(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8) Classrooms / Labs (القاعات والمعامل)
CREATE TABLE IF NOT EXISTS classrooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(30) UNIQUE NOT NULL,
  name_ar VARCHAR(100) NOT NULL,
  capacity SMALLINT NOT NULL DEFAULT 30 CHECK (capacity > 0),
  room_type VARCHAR(30) NOT NULL DEFAULT 'lecture', -- lecture / lab / hall
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9) Course Offerings (طرح المقرر في فصل دراسي محدد — إسناد الأستاذ اختياري NULL لأن الأستاذ قد يتغير كل فصل)
CREATE TABLE IF NOT EXISTS course_offerings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  semester_id UUID NOT NULL REFERENCES semesters(id) ON DELETE RESTRICT,
  section_code VARCHAR(20) NOT NULL DEFAULT 'A',
  instructor_id UUID REFERENCES instructors(id) ON DELETE SET NULL, -- اختياري (Optional)
  capacity SMALLINT NOT NULL DEFAULT 40 CHECK (capacity > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_offering_subject_semester_section UNIQUE (subject_id, semester_id, section_code)
);

-- 10) Electronic Class Schedules (الجداول الدراسية الإلكترونية)
CREATE TABLE IF NOT EXISTS schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offering_id UUID NOT NULL REFERENCES course_offerings(id) ON DELETE CASCADE,
  classroom_id UUID REFERENCES classrooms(id) ON DELETE SET NULL,
  day day_of_week NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_schedule_time CHECK (end_time > start_time)
);

-- 11) Enrollments (تنزيل المواد للطلبة)
CREATE TABLE IF NOT EXISTS enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  offering_id UUID NOT NULL REFERENCES course_offerings(id) ON DELETE RESTRICT,
  status enrollment_status NOT NULL DEFAULT 'enrolled',
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_student_offering UNIQUE (student_id, offering_id)
);

-- 12) Grades (الدرجات والتقييمات)
CREATE TABLE IF NOT EXISTS grades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enrollment_id UUID UNIQUE NOT NULL REFERENCES enrollments(id) ON DELETE CASCADE,
  coursework_score NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (coursework_score >= 0 AND coursework_score <= 40),
  midterm_score NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (midterm_score >= 0 AND midterm_score <= 30),
  final_score NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (final_score >= 0 AND final_score <= 60),
  total_score NUMERIC(5,2) GENERATED ALWAYS AS (coursework_score + midterm_score + final_score) STORED,
  letter_grade VARCHAR(5),
  passed BOOLEAN,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13) Attendance (الحضور والغياب)
CREATE TABLE IF NOT EXISTS attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enrollment_id UUID NOT NULL REFERENCES enrollments(id) ON DELETE CASCADE,
  session_date DATE NOT NULL,
  status attendance_status NOT NULL DEFAULT 'present',
  notes TEXT,
  recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_attendance_enrollment_date UNIQUE (enrollment_id, session_date)
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_specializations_department ON specializations(department_id);
CREATE INDEX IF NOT EXISTS idx_students_department ON students(department_id);
CREATE INDEX IF NOT EXISTS idx_subjects_department_sem ON subjects(department_id, semester_number);
CREATE INDEX IF NOT EXISTS idx_offerings_semester ON course_offerings(semester_id);
CREATE INDEX IF NOT EXISTS idx_offerings_instructor ON course_offerings(instructor_id);
CREATE INDEX IF NOT EXISTS idx_schedules_offering ON schedules(offering_id);
CREATE INDEX IF NOT EXISTS idx_schedules_classroom_day ON schedules(classroom_id, day);
CREATE INDEX IF NOT EXISTS idx_enrollments_student ON enrollments(student_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_offering ON enrollments(offering_id);
