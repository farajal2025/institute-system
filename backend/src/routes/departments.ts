import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { pool } from '../config/database';
import { authenticate, requireRole } from '../middleware/auth';

export const departmentsRouter = Router();

const departmentSchema = z.object({
  code: z.string().min(2).max(20),
  nameAr: z.string().min(2).max(150),
  nameEn: z.string().max(150).optional(),
  description: z.string().optional(),
  isActive: z.boolean().optional(),
});

const specializationSchema = z.object({
  departmentId: z.string().uuid(),
  code: z.string().min(2).max(30),
  nameAr: z.string().min(2).max(150),
  nameEn: z.string().max(150).optional(),
  totalSemesters: z.coerce.number().int().min(1).max(12).default(6),
  isActive: z.boolean().optional(),
});

// GET /api/departments
departmentsRouter.get('/', authenticate, async (_req: Request, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT d.id, d.code, d.name_ar, d.name_en, d.description, d.is_active, d.created_at,
              COALESCE(
                json_agg(
                  json_build_object(
                    'id', s.id,
                    'code', s.code,
                    'name_ar', s.name_ar,
                    'name_en', s.name_en,
                    'total_semesters', s.total_semesters,
                    'is_active', s.is_active
                  )
                ) FILTER (WHERE s.id IS NOT NULL), '[]'
              ) AS specializations
       FROM departments d
       LEFT JOIN specializations s ON s.department_id = d.id
       GROUP BY d.id
       ORDER BY d.code ASC`
    );
    res.json({ departments: result.rows });
  } catch (err) {
    console.error('List departments error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/departments (Admin only)
departmentsRouter.post('/', authenticate, requireRole('admin'), async (req: Request, res: Response) => {
  const parsed = departmentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const { code, nameAr, nameEn, description, isActive } = parsed.data;
  try {
    const result = await pool.query(
      `INSERT INTO departments (code, name_ar, name_en, description, is_active)
       VALUES ($1, $2, $3, $4, COALESCE($5, TRUE))
       RETURNING *`,
      [code.toUpperCase(), nameAr, nameEn ?? null, description ?? null, isActive ?? null]
    );
    res.status(201).json({ department: result.rows[0] });
  } catch (err: any) {
    if (err.code === '23505') {
      res.status(409).json({ error: 'Department code already exists' });
      return;
    }
    console.error('Create department error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/departments/:id (Admin only)
departmentsRouter.put('/:id', authenticate, requireRole('admin'), async (req: Request, res: Response) => {
  const parsed = departmentSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const { code, nameAr, nameEn, description, isActive } = parsed.data;
  try {
    const result = await pool.query(
      `UPDATE departments
       SET code = COALESCE($1, code),
           name_ar = COALESCE($2, name_ar),
           name_en = COALESCE($3, name_en),
           description = COALESCE($4, description),
           is_active = COALESCE($5, is_active),
           updated_at = NOW()
       WHERE id = $6
       RETURNING *`,
      [code ? code.toUpperCase() : null, nameAr ?? null, nameEn ?? null, description ?? null, isActive ?? null, req.params.id]
    );
    if (!result.rows[0]) {
      res.status(404).json({ error: 'Department not found' });
      return;
    }
    res.json({ department: result.rows[0] });
  } catch (err) {
    console.error('Update department error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/departments/specializations (Admin only)
departmentsRouter.post('/specializations', authenticate, requireRole('admin'), async (req: Request, res: Response) => {
  const parsed = specializationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const { departmentId, code, nameAr, nameEn, totalSemesters, isActive } = parsed.data;
  try {
    const result = await pool.query(
      `INSERT INTO specializations (department_id, code, name_ar, name_en, total_semesters, is_active)
       VALUES ($1, $2, $3, $4, $5, COALESCE($6, TRUE))
       RETURNING *`,
      [departmentId, code.toUpperCase(), nameAr, nameEn ?? null, totalSemesters, isActive ?? null]
    );
    res.status(201).json({ specialization: result.rows[0] });
  } catch (err: any) {
    if (err.code === '23505') {
      res.status(409).json({ error: 'Specialization code already exists' });
      return;
    }
    console.error('Create specialization error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/departments/specializations/:id (Admin only)
departmentsRouter.put('/specializations/:id', authenticate, requireRole('admin'), async (req: Request, res: Response) => {
  const parsed = specializationSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const { departmentId, code, nameAr, nameEn, totalSemesters, isActive } = parsed.data;
  try {
    const result = await pool.query(
      `UPDATE specializations
       SET department_id = COALESCE($1, department_id),
           code = COALESCE($2, code),
           name_ar = COALESCE($3, name_ar),
           name_en = COALESCE($4, name_en),
           total_semesters = COALESCE($5, total_semesters),
           is_active = COALESCE($6, is_active),
           updated_at = NOW()
       WHERE id = $7
       RETURNING *`,
      [
        departmentId ?? null,
        code ? code.toUpperCase() : null,
        nameAr ?? null,
        nameEn ?? null,
        totalSemesters ?? null,
        isActive ?? null,
        req.params.id,
      ]
    );
    if (!result.rows[0]) {
      res.status(404).json({ error: 'Specialization not found' });
      return;
    }
    res.json({ specialization: result.rows[0] });
  } catch (err) {
    console.error('Update specialization error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});
