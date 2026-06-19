import { Router, Response } from 'express';
import prisma from '../db/prisma';
import { authenticateJWT, AuthRequest } from '../middleware/auth';

const router = Router();

router.get('/', authenticateJWT, async (req: AuthRequest, res: Response) => {
  try {
    const { communityId } = req.query;
    const where = communityId ? { communityId: communityId as string } : {};

    const rides = await prisma.ride.findMany({
      where,
      include: {
        creator: { select: { id: true, name: true, avatar: true } },
        _count: { select: { participants: true } },
      },
      orderBy: { dateTime: 'asc' },
    });

    res.json(rides.map((r) => ({ ...r, participantCount: r._count.participants })));
  } catch (err) {
    console.error('List rides error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/', authenticateJWT, async (req: AuthRequest, res: Response) => {
  try {
    const { title, description, communityId, dateTime, startLocation, endLocation, maxRiders, difficulty, routeData } = req.body;

    if (!title || !communityId || !dateTime) {
      res.status(400).json({ error: 'Title, communityId, and dateTime are required' });
      return;
    }

    const ride = await prisma.ride.create({
      data: {
        title,
        description: description || null,
        communityId,
        dateTime: new Date(dateTime),
        startLocation: startLocation || null,
        endLocation: endLocation || null,
        maxRiders: maxRiders ? parseInt(maxRiders) : null,
        difficulty: difficulty || null,
        routeData: routeData ? JSON.stringify(routeData) : null,
        creatorId: req.user!.userId,
        participants: {
          create: { userId: req.user!.userId, status: 'going' },
        },
      },
      include: {
        creator: { select: { id: true, name: true, avatar: true } },
        _count: { select: { participants: true } },
      },
    });

    res.status(201).json({ ...ride, participantCount: ride._count.participants });
  } catch (err) {
    console.error('Create ride error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/:id', authenticateJWT, async (req: AuthRequest, res: Response) => {
  try {
    const ride = await prisma.ride.findUnique({
      where: { id: String(req.params.id) },
      include: {
        creator: { select: { id: true, name: true, avatar: true } },
        participants: {
          include: { user: { select: { id: true, name: true, avatar: true } } },
        },
      },
    });

    if (!ride) {
      res.status(404).json({ error: 'Ride not found' });
      return;
    }

    res.json(ride);
  } catch (err) {
    console.error('Get ride error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/:id/join', authenticateJWT, async (req: AuthRequest, res: Response) => {
  try {
    const rideId = String(req.params.id);
    const userId = req.user!.userId;
    const { status } = req.body;

    const existing = await prisma.rideParticipant.findUnique({
      where: { rideId_userId: { rideId, userId } },
    });
    if (existing) {
      res.status(409).json({ error: 'Already a participant' });
      return;
    }

    const participant = await prisma.rideParticipant.create({
      data: { rideId, userId, status: status || 'going' },
      include: { user: { select: { id: true, name: true, avatar: true } } },
    });

    res.status(201).json(participant);
  } catch (err) {
    console.error('Join ride error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/:id/leave', authenticateJWT, async (req: AuthRequest, res: Response) => {
  try {
    const rideId = String(req.params.id);
    const userId = req.user!.userId;

    const participant = await prisma.rideParticipant.findUnique({
      where: { rideId_userId: { rideId, userId } },
    });
    if (!participant) {
      res.status(404).json({ error: 'Not a participant' });
      return;
    }

    await prisma.rideParticipant.delete({
      where: { rideId_userId: { rideId, userId } },
    });

    res.json({ message: 'Left ride successfully' });
  } catch (err) {
    console.error('Leave ride error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/:id/tracking', authenticateJWT, async (req: AuthRequest, res: Response) => {
  try {
    const { lat, lon } = req.body;
    if (lat === undefined || lon === undefined) {
      res.status(400).json({ error: 'Lat and lon are required' });
      return;
    }

    const tracking = await prisma.rideTracking.create({
      data: {
        rideId: String(req.params.id),
        userId: req.user!.userId,
        lat: parseFloat(lat),
        lon: parseFloat(lon),
      },
    });

    res.status(201).json(tracking);
  } catch (err) {
    console.error('Update tracking error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/:id/tracking', authenticateJWT, async (req: AuthRequest, res: Response) => {
  try {
    const tracking = await prisma.rideTracking.findMany({
      where: { rideId: String(req.params.id) },
      include: {
        user: { select: { id: true, name: true, avatar: true } },
      },
      orderBy: { timestamp: 'asc' },
    });

    res.json(tracking);
  } catch (err) {
    console.error('Get tracking error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
