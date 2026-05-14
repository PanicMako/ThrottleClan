import { Router } from 'express';
import prisma from '../db/prisma';
import { authenticateJWT, AuthRequest } from '../middleware/auth';

const router = Router();

router.use(authenticateJWT);

// Get all posts (threads)
router.get('/', async (req: AuthRequest, res) => {
  try {
    const posts = await prisma.post.findMany({
      include: {
        user: {
          select: { name: true }
        },
        group: {
          select: { name: true }
        }
      },
      orderBy: { timestamp: 'desc' }
    });
    res.json(posts);
  } catch (error) {
    console.error('Error fetching posts:', error);
    res.status(500).json({ error: 'Failed to fetch posts' });
  }
});

// Create a new post
router.post('/', async (req: AuthRequest, res) => {
  try {
    const userId = req.user.id;
    const { content, groupId } = req.body;

    const newPost = await prisma.post.create({
      data: {
        userId,
        content,
        groupId, // Optional
      },
    });

    res.status(201).json(newPost);
  } catch (error) {
    console.error('Error creating post:', error);
    res.status(500).json({ error: 'Failed to create post' });
  }
});

export default router;
