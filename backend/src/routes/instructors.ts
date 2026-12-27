import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { pool } from '../config/database';
import { authenticate, requireRole } from '../middleware/auth';

export const instructorsRouter = Router();

const instructorSchema = z.object({
  userId: z.string().uuid().nullable().optional(),
  employeeNumber: z.string().min(2).max(40),
  departmentId: z.string().uuid().nullable().optional(),
  academicTitle: z.string().max(80).optional(),
  specialty: z.string().max(150).optional(),
  isActive: z.boolean().optional(),
});

// GET /api/instructors?departmentId=
instructorsRouter.get('/', authenticate, async (req: Request, res: Response) => {
  const { departmentId } = req.query;
  const params: any[] = [];
  let where = '';
  if (departmentId) {
    params.push(departmentId);
    where = 'WHERE i.department_id = $1';
  }
  try {
    const result = await pool.query(
      `SELECT i.*, u.full_name, u.email, u.phone, d.name_ar AS department_name
       FROM instructors i
       LEFT JOIN users u ON u.id = i.user_id
       LEFT JOIN departments d ON d.id = i.department_id
       ${where}
       ORDER BY i.employee_number ASC`,
      params
    );
    res.json({ instructors: result.rows });
  } catch (err) {
    console.error('List instructors error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/instructors (Admin / Registrar)
instructorsRouter.post('/', authenticate, requireRole('admin', 'registrar'), async (req: Request, res: Response) => {
  const parsed = instructorSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const d = parsed.data;
  try {
    const result = await pool.query(
      `INSERT INTO instructors (user_id, employee_number, department_id, academic_title, specialty, is_active)
       VALUES ($1, $2, $3, $4, $5, COALESCE($6, TRUE))
       RETURNING *`,
      [d.userId ?? null, d.employeeNumber, d.departmentId ?? null, d.academicTitle ?? null, d.specialty ?? null, d.isActive ?? null]
    );
    res.status(201).json({ instructor: result.rows[0] });
  } catch (err: any) {
    if (err.code === '23505') {
      res.status(409).json({ error: 'Employee number already exists' });
      return;
    }
    console.error('Create instructor error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/instructors/:id (Admin / Registrar)
instructorsRouter.put('/:id', authenticate, requireRole('admin', 'registrar'), async (req: Request, res: Response) => {
  const parsed = instructorSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const d = parsed.data;
  try {
    const result = await pool.query(
      `UPDATE instructors
       SET department_id = COALESCE($1, department_id),
           academic_title = COALESCE($2, academic_title),
           specialty = COALESCE($3, specialty),
           is_active = COALESCE($4, is_active),
           updated_at = NOW()
       WHERE id = $5
       RETURNING *`,
      [d.departmentId ?? null, d.academicTitle ?? null, d.specialty ?? null, d.isActive ?? null, req.params.id]
    );
    if (!result.rows[0]) {
      res.status(404).json({ error: 'Instructor not found' });
      return;
    }
    res.json({ instructor: result.rows[0] });
  } catch (err) {
    console.error('Update instructor error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});
