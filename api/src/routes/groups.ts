import { Router } from 'express';
import prisma from '../db/prisma';
import { authenticateJWT, AuthRequest } from '../middleware/auth';

const router = Router();

router.use(authenticateJWT);

// Get all groups
router.get('/', async (req: AuthRequest, res) => {
  try {
    const groups = await prisma.group.findMany({
      include: {
        _count: {
          select: { members: true }
        }
      }
    });
    res.json(groups);
  } catch (error) {
    console.error('Error fetching groups:', error);
    res.status(500).json({ error: 'Failed to fetch groups' });
  }
});

// Create a new group
router.post('/', async (req: AuthRequest, res) => {
  try {
    const userId = req.user.id;
    const { name, description, privacy } = req.body;

    const newGroup = await prisma.group.create({
      data: {
        name,
        description,
        privacy: privacy || 'public',
        members: {
          create: {
            userId,
            role: 'admin' // Creator is admin
          }
        }
      },
    });

    res.status(201).json(newGroup);
  } catch (error) {
    console.error('Error creating group:', error);
    res.status(500).json({ error: 'Failed to create group' });
  }
});

// Join a group
router.post('/:id/join', async (req: AuthRequest, res) => {
  try {
    const userId = req.user.id;
    const groupId = req.params.id as string;

    // Check if already a member
    const existingMember = await prisma.groupMember.findUnique({
      where: {
        groupId_userId: { groupId, userId }
      }
    });

    if (existingMember) {
      res.status(400).json({ error: 'Already a member of this group' });
      return;
    }

    const newMember = await prisma.groupMember.create({
      data: {
        groupId,
        userId,
        role: 'member'
      }
    });

    res.status(201).json(newMember);
  } catch (error) {
    console.error('Error joining group:', error);
    res.status(500).json({ error: 'Failed to join group' });
  }
});

export default router;
