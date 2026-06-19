import { Router, Response } from 'express';
import prisma from '../db/prisma';
import { authenticateJWT, AuthRequest } from '../middleware/auth';

const router = Router();

router.get('/', authenticateJWT, async (req: AuthRequest, res: Response) => {
  try {
    const communities = await prisma.community.findMany({
      include: {
        _count: { select: { members: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(communities.map((c) => ({ ...c, memberCount: c._count.members })));
  } catch (err) {
    console.error('List communities error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/', authenticateJWT, async (req: AuthRequest, res: Response) => {
  try {
    const { name, description, privacy } = req.body;
    if (!name) {
      res.status(400).json({ error: 'Name is required' });
      return;
    }

    const community = await prisma.community.create({
      data: {
        name,
        description: description || null,
        privacy: privacy || 'public',
        members: {
          create: { userId: req.user!.userId, role: 'admin' },
        },
      },
      include: {
        _count: { select: { members: true } },
      },
    });

    res.status(201).json({ ...community, memberCount: community._count.members });
  } catch (err) {
    console.error('Create community error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/:id', authenticateJWT, async (req: AuthRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const community = await prisma.community.findUnique({
      where: { id },
      include: {
        members: {
          include: { user: { select: { id: true, name: true, avatar: true } } },
        },
        _count: { select: { posts: true, rides: true, members: true } },
      },
    });

    if (!community) {
      res.status(404).json({ error: 'Community not found' });
      return;
    }

    res.json({
      ...community,
      postCount: community._count.posts,
      rideCount: community._count.rides,
      memberCount: community._count.members,
    });
  } catch (err) {
    console.error('Get community error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/:id/join', authenticateJWT, async (req: AuthRequest, res: Response) => {
  try {
    const communityId = String(req.params.id);
    const userId = req.user!.userId;

    const existing = await prisma.communityMember.findUnique({
      where: { communityId_userId: { communityId, userId } },
    });
    if (existing) {
      res.status(409).json({ error: 'Already a member of this community' });
      return;
    }

    const membership = await prisma.communityMember.create({
      data: { communityId, userId, role: 'member' },
    });

    res.status(201).json(membership);
  } catch (err) {
    console.error('Join community error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/:id/leave', authenticateJWT, async (req: AuthRequest, res: Response) => {
  try {
    const communityId = String(req.params.id);
    const userId = req.user!.userId;

    const membership = await prisma.communityMember.findUnique({
      where: { communityId_userId: { communityId, userId } },
    });
    if (!membership) {
      res.status(404).json({ error: 'Not a member of this community' });
      return;
    }

    if (membership.role === 'admin') {
      const adminCount = await prisma.communityMember.count({
        where: { communityId, role: 'admin' },
      });
      if (adminCount <= 1) {
        res.status(400).json({ error: 'Cannot leave as the last admin' });
        return;
      }
    }

    await prisma.communityMember.delete({
      where: { communityId_userId: { communityId, userId } },
    });

    res.json({ message: 'Left community successfully' });
  } catch (err) {
    console.error('Leave community error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
