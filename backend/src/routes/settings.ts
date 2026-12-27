import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { pool } from '../config/database';
import { authenticate, requireRole } from '../middleware/auth';

export const settingsRouter = Router();

const settingsSchema = z.object({
  nameAr: z.string().min(2).max(200),
  nameEn: z.string().max(200).optional(),
  logoUrl: z.string().max(3_000_000).optional(), // يدعم رابط مباشر أو صورة مرفوعة بصيغة Base64
  phone: z.string().max(50).optional(),
  email: z.string().max(150).optional(),
  address: z.string().max(500).optional(),
});

// GET /api/settings (عام ليعرض اسم المؤسسة والشعار في شاشة الدخول والتقارير)
settingsRouter.get('/', async (_req: Request, res: Response) => {
  try {
    const result = await pool.query(
      'SELECT id, name_ar, name_en, logo_url, phone, email, address, updated_at FROM institute_settings WHERE id = 1'
    );
    if (!result.rows[0]) {
      res.json({
        settings: {
          id: 1,
          name_ar: 'اسم المعهد العالي',
          name_en: 'Higher Institute',
          logo_url: '',
          phone: '',
          email: '',
          address: '',
        },
      });
      return;
    }
    res.json({ settings: result.rows[0] });
  } catch (err) {
    console.error('Get settings error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/settings (مدير النظام فقط)
settingsRouter.put('/', authenticate, requireRole('admin'), async (req: Request, res: Response) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'بيانات غير صالحة أو حجم الصورة كبير جداً', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const { nameAr, nameEn, logoUrl, phone, email, address } = parsed.data;
  try {
    const result = await pool.query(
      `INSERT INTO institute_settings (id, name_ar, name_en, logo_url, phone, email, address, updated_at)
       VALUES (1, $1, $2, $3, $4, $5, $6, NOW())
       ON CONFLICT (id) DO UPDATE
       SET name_ar = EXCLUDED.name_ar,
           name_en = EXCLUDED.name_en,
           logo_url = EXCLUDED.logo_url,
           phone = EXCLUDED.phone,
           email = EXCLUDED.email,
           address = EXCLUDED.address,
           updated_at = NOW()
       RETURNING id, name_ar, name_en, logo_url, phone, email, address, updated_at`,
      [nameAr, nameEn ?? '', logoUrl ?? '', phone ?? '', email ?? '', address ?? '']
    );
    res.json({ settings: result.rows[0] });
  } catch (err) {
    console.error('Update settings error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});
