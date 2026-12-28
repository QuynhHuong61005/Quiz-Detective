import { Router } from 'express';
import { prisma } from '../db';
import { hydrateCaseRow } from '../utils/caseHydrate';

const router = Router();

router.get('/', async (_req, res) => {
  const rows = await prisma.detectiveCase.findMany({
    orderBy: { createdAt: 'asc' },
  });
  res.json({ cases: rows.map(hydrateCaseRow) });
});

router.get('/:id', async (req, res) => {
  const item = await prisma.detectiveCase.findFirst({
    where: { OR: [{ id: req.params.id }, { slug: req.params.id }] },
  });
  if (!item) {
    res.status(404).json({ error: 'Không tìm thấy vụ án.' });
    return;
  }
  res.json({ caseItem: hydrateCaseRow(item) });
});

export default router;
