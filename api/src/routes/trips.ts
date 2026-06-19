import { Router, Response } from 'express';
import prisma from '../db/prisma';
import { authenticateJWT, AuthRequest } from '../middleware/auth';

const router = Router();

router.get('/', authenticateJWT, async (req: AuthRequest, res: Response) => {
  try {
    const trips = await prisma.trip.findMany({
      where: { userId: req.user!.userId },
      include: { waypoints: { orderBy: { index: 'asc' } } },
      orderBy: { createdAt: 'desc' },
    });

    res.json(trips);
  } catch (err) {
    console.error('List trips error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/', authenticateJWT, async (req: AuthRequest, res: Response) => {
  try {
    const { title, description, profileType, routeData, distance, duration, countries, waypoints, checklists } = req.body;

    if (!title) {
      res.status(400).json({ error: 'Title is required' });
      return;
    }

    const trip = await prisma.trip.create({
      data: {
        title,
        description: description || null,
        profileType: profileType || null,
        routeData: routeData ? JSON.stringify(routeData) : null,
        distance: distance ? String(distance) : null,
        duration: duration ? String(duration) : null,
        countries: countries ? JSON.stringify(countries) : null,
        userId: req.user!.userId,
        waypoints: waypoints
          ? { create: waypoints.map((wp: any, i: number) => ({ index: i, lat: wp.lat, lon: wp.lon, name: wp.name || null, type: wp.type || 'stop' })) }
          : undefined,
        checklists: checklists
          ? { create: checklists.map((cl: any) => ({ category: cl.category, items: Array.isArray(cl.items) ? JSON.stringify(cl.items) : cl.items })) }
          : undefined,
      },
      include: { waypoints: { orderBy: { index: 'asc' } }, checklists: true },
    });

    res.status(201).json(trip);
  } catch (err) {
    console.error('Create trip error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/:id', authenticateJWT, async (req: AuthRequest, res: Response) => {
  try {
    const trip = await prisma.trip.findUnique({
      where: { id: String(req.params.id) },
      include: { waypoints: { orderBy: { index: 'asc' } }, checklists: true },
    });

    if (!trip) {
      res.status(404).json({ error: 'Trip not found' });
      return;
    }

    if (trip.userId !== req.user!.userId) {
      res.status(403).json({ error: 'Not authorized' });
      return;
    }

    res.json(trip);
  } catch (err) {
    console.error('Get trip error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.put('/:id/checklist', authenticateJWT, async (req: AuthRequest, res: Response) => {
  try {
    const trip = await prisma.trip.findUnique({ where: { id: String(req.params.id) } });
    if (!trip) {
      res.status(404).json({ error: 'Trip not found' });
      return;
    }
    if (trip.userId !== req.user!.userId) {
      res.status(403).json({ error: 'Not authorized' });
      return;
    }

    const { checklists } = req.body;
    if (!Array.isArray(checklists)) {
      res.status(400).json({ error: 'checklists array is required' });
      return;
    }

    await prisma.checklist.deleteMany({ where: { tripId: String(req.params.id) } });

    const created = await Promise.all(
      checklists.map((cl: any) =>
        prisma.checklist.create({
          data: {
            category: cl.category,
            items: Array.isArray(cl.items) ? JSON.stringify(cl.items) : cl.items,
            tripId: String(req.params.id),
          },
        })
      )
    );

    res.json(created);
  } catch (err) {
    console.error('Update checklist error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/:id', authenticateJWT, async (req: AuthRequest, res: Response) => {
  try {
    const trip = await prisma.trip.findUnique({ where: { id: String(req.params.id) } });
    if (!trip) {
      res.status(404).json({ error: 'Trip not found' });
      return;
    }
    if (trip.userId !== req.user!.userId) {
      res.status(403).json({ error: 'Not authorized' });
      return;
    }

    await prisma.trip.delete({ where: { id: String(req.params.id) } });
    res.json({ message: 'Trip deleted successfully' });
  } catch (err) {
    console.error('Delete trip error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
