import { Router } from 'express';
import prisma from '../db/prisma';
import { authenticateJWT, AuthRequest } from '../middleware/auth';

const router = Router();

// Middleware to protect all trip routes
router.use(authenticateJWT);

// Get all trips for the authenticated user
router.get('/', async (req: AuthRequest, res) => {
  try {
    const userId = req.user.id;
    const trips = await prisma.trip.findMany({
      where: { userId },
      orderBy: { creationDate: 'desc' }
    });
    res.json(trips);
  } catch (error) {
    console.error('Error fetching trips:', error);
    res.status(500).json({ error: 'Failed to fetch trips' });
  }
});

// Create a new trip
router.post('/', async (req: AuthRequest, res) => {
  try {
    const userId = req.user.id;
    const { title, description, routeData, profileType } = req.body;

    const newTrip = await prisma.trip.create({
      data: {
        userId,
        title,
        description,
        routeData: JSON.stringify(routeData), // Store as string for SQLite
        profileType,
      },
    });

    res.status(201).json(newTrip);
  } catch (error) {
    console.error('Error creating trip:', error);
    res.status(500).json({ error: 'Failed to create trip' });
  }
});

// Get specific trip
router.get('/:id', async (req: AuthRequest, res) => {
  try {
    const trip = await prisma.trip.findUnique({
      where: { id: req.params.id as string }
    });

    if (!trip || trip.userId !== req.user.id) {
      res.status(404).json({ error: 'Trip not found' });
      return;
    }

    res.json(trip);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch trip' });
  }
});

export default router;
