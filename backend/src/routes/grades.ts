import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { pool } from '../config/database';
import { authenticate, requireRole } from '../middleware/auth';

export const gradesRouter = Router();

const gradeSchema = z.object({
  enrollmentId: z.string().uuid(),
  courseworkScore: z.coerce.number().min(0).max(40).default(0),
  midtermScore: z.coerce.number().min(0).max(30).default(0),
  finalScore: z.coerce.number().min(0).max(60).default(0),
});

function computeGrade(total: number): { letter: string; passed: boolean } {
  if (total >= 85) return { letter: 'A', passed: true };
  if (total >= 75) return { letter: 'B', passed: true };
  if (total >= 65) return { letter: 'C', passed: true };
  if (total >= 50) return { letter: 'D', passed: true };
  return { letter: 'F', passed: false };
}

// POST /api/grades (إدخال أو تحديث درجة — الإدارة أو المسجل أو أستاذ المادة)
gradesRouter.post('/', authenticate, requireRole('admin', 'registrar', 'head_of_department', 'instructor'), async (req: Request, res: Response) => {
  const parsed = gradeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.flatten().fieldErrors });
    return;
  }
  const { enrollmentId, courseworkScore, midtermScore, finalScore } = parsed.data;
  const total = courseworkScore + midtermScore + finalScore;
  if (total > 100) {
    res.status(400).json({ error: 'مجموع الدرجات يجب ألا يتجاوز 100' });
    return;
  }
  const { letter, passed } = computeGrade(total);

  try {
    const result = await pool.query(
      `INSERT INTO grades (enrollment_id, coursework_score, midterm_score, final_score, letter_grade, passed, updated_by, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
       ON CONFLICT (enrollment_id) DO UPDATE
       SET coursework_score = EXCLUDED.coursework_score,
           midterm_score = EXCLUDED.midterm_score,
           final_score = EXCLUDED.final_score,
           letter_grade = EXCLUDED.letter_grade,
           passed = EXCLUDED.passed,
           updated_by = EXCLUDED.updated_by,
           updated_at = NOW()
       RETURNING *`,
      [enrollmentId, courseworkScore, midtermScore, finalScore, letter, passed, req.user!.userId]
    );
    res.status(200).json({ grade: result.rows[0] });
  } catch (err) {
    console.error('Upsert grade error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/grades/offering/:offeringId
gradesRouter.get('/offering/:offeringId', authenticate, requireRole('admin', 'registrar', 'head_of_department', 'instructor'), async (req: Request, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT e.id AS enrollment_id, st.student_number, u.full_name AS student_name,
              g.coursework_score, g.midterm_score, g.final_score, g.total_score,
              g.letter_grade, g.passed, g.updated_at
       FROM enrollments e
       JOIN students st ON st.id = e.student_id
       LEFT JOIN users u ON u.id = st.user_id
       LEFT JOIN grades g ON g.enrollment_id = e.id
       WHERE e.offering_id = $1 AND e.status <> 'dropped'
       ORDER BY st.student_number ASC`,
      [req.params.offeringId]
    );
    res.json({ grades: result.rows });
  } catch (err) {
    console.error('List offering grades error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/grades/student/:studentId (كشف الدرجات)
gradesRouter.get('/student/:studentId', authenticate, async (req: Request, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT sem.academic_year, sem.term, sem.name_ar AS semester_name,
              sub.code AS subject_code, sub.name_ar AS subject_name, sub.credit_units,
              g.coursework_score, g.midterm_score, g.final_score, g.total_score,
              g.letter_grade, g.passed
       FROM enrollments e
       JOIN course_offerings co ON co.id = e.offering_id
       JOIN subjects sub ON sub.id = co.subject_id
       JOIN semesters sem ON sem.id = co.semester_id
       LEFT JOIN grades g ON g.enrollment_id = e.id
       WHERE e.student_id = $1 AND e.status <> 'dropped'
       ORDER BY sem.academic_year DESC, sem.term DESC, sub.code ASC`,
      [req.params.studentId]
    );

    const rows = result.rows;
    let totalUnits = 0;
    let weightedSum = 0;
    for (const r of rows) {
      if (r.total_score !== null && r.total_score !== undefined) {
        totalUnits += Number(r.credit_units);
        weightedSum += Number(r.total_score) * Number(r.credit_units);
      }
    }
    const average = totalUnits > 0 ? Number((weightedSum / totalUnits).toFixed(2)) : null;

    res.json({ transcript: rows, summary: { totalUnits, weightedAverage: average } });
  } catch (err) {
    console.error('Student transcript error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});
