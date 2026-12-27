-- جدول إعدادات المؤسسة (اسم المعهد، الشعار، بيانات التواصل)
CREATE TABLE IF NOT EXISTS institute_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  name_ar VARCHAR(200) NOT NULL DEFAULT 'اسم المعهد العالي',
  name_en VARCHAR(200) DEFAULT 'Higher Institute',
  logo_url TEXT DEFAULT '',
  phone VARCHAR(50) DEFAULT '',
  email VARCHAR(150) DEFAULT '',
  address TEXT DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO institute_settings (id, name_ar, name_en)
VALUES (1, 'اسم المعهد العالي', 'Higher Institute')
ON CONFLICT (id) DO NOTHING;
