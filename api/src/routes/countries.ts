import { Router, Response } from 'express';
import prisma from '../db/prisma';
import { AuthRequest } from '../middleware/auth';

const router = Router();

router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const countries = await prisma.countryInfo.findMany({
      select: { id: true, countryCode: true, countryName: true, continent: true },
      orderBy: { countryName: 'asc' },
    });

    res.json(countries);
  } catch (err) {
    console.error('List countries error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/:code', async (req: AuthRequest, res: Response) => {
  try {
    const country = await prisma.countryInfo.findUnique({
      where: { countryCode: String(req.params.code).toUpperCase() },
    });

    if (!country) {
      res.status(404).json({ error: 'Country not found' });
      return;
    }

    res.json(country);
  } catch (err) {
    console.error('Get country error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
