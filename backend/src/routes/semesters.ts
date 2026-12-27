import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { pool } from '../config/database';
import { authenticate, requireRole } from '../middleware/auth';

export const semestersRouter = Router();

const semesterSchema = z.object({
  academicYear: z.string().regex(/^\d{4}-\d{4}$/, 'Use format YYYY-YYYY'),
  term: z.enum(['fall', 'spring']),
  nameAr: z.string().min(2).max(100),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  isActive: z.boolean().optional(),
});

// GET /api/semesters
semestersRouter.get('/', authenticate, async (_req: Request, res: Response) => {
  try {
    const result = await pool.query(
      'SELECT * FROM semesters ORDER BY academic_year DESC, term DESC'
    );
    res.json({ semesters: result.rows });
  } catch (err) {
    console.error('List semesters error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/semesters (Admin / Registrar)
semestersRouter.post('/', authenticate, requireRole('admin', 'registrar'), async (req: Request, res: Response) => {
  const parsed = semesterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const { academicYear, term, nameAr, startDate, endDate, isActive } = parsed.data;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (isActive) {
      await client.query('UPDATE semesters SET is_active = FALSE');
    }
    const result = await client.query(
      `INSERT INTO semesters (academic_year, term, name_ar, start_date, end_date, is_active)
       VALUES ($1, $2, $3, $4, $5, COALESCE($6, FALSE))
       RETURNING *`,
      [academicYear, term, nameAr, startDate, endDate, isActive ?? null]
    );
    await client.query('COMMIT');
    res.status(201).json({ semester: result.rows[0] });
  } catch (err: any) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      res.status(409).json({ error: 'Semester already exists for this academic year and term' });
      return;
    }
    if (err.code === '23514') {
      res.status(400).json({ error: 'end_date must be after start_date' });
      return;
    }
    console.error('Create semester error:', err);
    res.status(500).json({ error: 'Internal server error' });
  } finally {
    client.release();
  }
});

// PATCH /api/semesters/:id/activate (Admin / Registrar)
semestersRouter.patch('/:id/activate', authenticate, requireRole('admin', 'registrar'), async (req: Request, res: Response) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('UPDATE semesters SET is_active = FALSE');
    const result = await client.query(
      'UPDATE semesters SET is_active = TRUE, updated_at = NOW() WHERE id = $1 RETURNING *',
      [req.params.id]
    );
    if (!result.rows[0]) {
      await client.query('ROLLBACK');
      res.status(404).json({ error: 'Semester not found' });
      return;
    }
    await client.query('COMMIT');
    res.json({ semester: result.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Activate semester error:', err);
    res.status(500).json({ error: 'Internal server error' });
  } finally {
    client.release();
  }
});
