import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { pool } from '../config/database';
import { authenticate, requireRole } from '../middleware/auth';

export const subjectsRouter = Router();

const subjectSchema = z.object({
  code: z.string().min(2).max(30),
  nameAr: z.string().min(2).max(150),
  nameEn: z.string().max(150).optional(),
  departmentId: z.string().uuid(),
  specializationId: z.string().uuid().nullable().optional(),
  semesterNumber: z.coerce.number().int().min(1).max(12),
  creditUnits: z.coerce.number().int().min(1).max(10).default(3),
  prerequisiteId: z.string().uuid().nullable().optional(),
  isActive: z.boolean().optional(),
});

// GET /api/subjects?departmentId=&specializationId=&semesterNumber=
subjectsRouter.get('/', authenticate, async (req: Request, res: Response) => {
  const { departmentId, specializationId, semesterNumber } = req.query;
  const conditions: string[] = [];
  const params: any[] = [];

  if (departmentId) {
    params.push(departmentId);
    conditions.push(`s.department_id = $${params.length}`);
  }
  if (specializationId) {
    params.push(specializationId);
    conditions.push(`s.specialization_id = $${params.length}`);
  }
  if (semesterNumber) {
    params.push(Number(semesterNumber));
    conditions.push(`s.semester_number = $${params.length}`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  try {
    const result = await pool.query(
      `SELECT s.*, d.name_ar AS department_name, sp.name_ar AS specialization_name
       FROM subjects s
       JOIN departments d ON d.id = s.department_id
       LEFT JOIN specializations sp ON sp.id = s.specialization_id
       ${where}
       ORDER BY s.semester_number ASC, s.code ASC`,
      params
    );
    res.json({ subjects: result.rows });
  } catch (err) {
    console.error('List subjects error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/subjects (Admin / Head of Department)
subjectsRouter.post('/', authenticate, requireRole('admin', 'head_of_department'), async (req: Request, res: Response) => {
  const parsed = subjectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const d = parsed.data;
  try {
    const result = await pool.query(
      `INSERT INTO subjects (code, name_ar, name_en, department_id, specialization_id, semester_number, credit_units, prerequisite_id, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE($9, TRUE))
       RETURNING *`,
      [
        d.code.toUpperCase(),
        d.nameAr,
        d.nameEn ?? null,
        d.departmentId,
        d.specializationId ?? null,
        d.semesterNumber,
        d.creditUnits,
        d.prerequisiteId ?? null,
        d.isActive ?? null,
      ]
    );
    res.status(201).json({ subject: result.rows[0] });
  } catch (err: any) {
    if (err.code === '23505') {
      res.status(409).json({ error: 'Subject code already exists' });
      return;
    }
    console.error('Create subject error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/subjects/:id (Admin / Head of Department)
subjectsRouter.put('/:id', authenticate, requireRole('admin', 'head_of_department'), async (req: Request, res: Response) => {
  const parsed = subjectSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const d = parsed.data;
  try {
    const result = await pool.query(
      `UPDATE subjects
       SET code = COALESCE($1, code),
           name_ar = COALESCE($2, name_ar),
           name_en = COALESCE($3, name_en),
           department_id = COALESCE($4, department_id),
           specialization_id = COALESCE($5, specialization_id),
           semester_number = COALESCE($6, semester_number),
           credit_units = COALESCE($7, credit_units),
           prerequisite_id = COALESCE($8, prerequisite_id),
           is_active = COALESCE($9, is_active),
           updated_at = NOW()
       WHERE id = $10
       RETURNING *`,
      [
        d.code ? d.code.toUpperCase() : null,
        d.nameAr ?? null,
        d.nameEn ?? null,
        d.departmentId ?? null,
        d.specializationId ?? null,
        d.semesterNumber ?? null,
        d.creditUnits ?? null,
        d.prerequisiteId ?? null,
        d.isActive ?? null,
        req.params.id,
      ]
    );
    if (!result.rows[0]) {
      res.status(404).json({ error: 'Subject not found' });
      return;
    }
    res.json({ subject: result.rows[0] });
  } catch (err) {
    console.error('Update subject error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});
