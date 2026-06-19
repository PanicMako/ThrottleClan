import { Router, Response } from 'express';
import prisma from '../db/prisma';
import { authenticateJWT, AuthRequest } from '../middleware/auth';

const router = Router();

router.get('/', authenticateJWT, async (req: AuthRequest, res: Response) => {
  try {
    const { communityId } = req.query;
    const where = communityId ? { communityId: communityId as string } : {};

    const posts = await prisma.post.findMany({
      where,
      include: {
        user: { select: { id: true, name: true, avatar: true } },
        _count: { select: { comments: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json(posts.map((p) => ({ ...p, commentCount: p._count.comments })));
  } catch (err) {
    console.error('List posts error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/', authenticateJWT, async (req: AuthRequest, res: Response) => {
  try {
    const { content, communityId, title } = req.body;
    if (!content || !communityId) {
      res.status(400).json({ error: 'Content and communityId are required' });
      return;
    }

    const post = await prisma.post.create({
      data: {
        content,
        title: title || null,
        communityId,
        userId: req.user!.userId,
      },
      include: {
        user: { select: { id: true, name: true, avatar: true } },
        _count: { select: { comments: true } },
      },
    });

    res.status(201).json({ ...post, commentCount: post._count.comments });
  } catch (err) {
    console.error('Create post error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/:id/comments', async (req: AuthRequest, res: Response) => {
  try {
    const comments = await prisma.comment.findMany({
      where: { postId: String(req.params.id) },
      include: {
        user: { select: { id: true, name: true, avatar: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    res.json(comments);
  } catch (err) {
    console.error('Get comments error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/:id/comments', authenticateJWT, async (req: AuthRequest, res: Response) => {
  try {
    const { content } = req.body;
    if (!content) {
      res.status(400).json({ error: 'Content is required' });
      return;
    }

    const post = await prisma.post.findUnique({ where: { id: String(req.params.id) } });
    if (!post) {
      res.status(404).json({ error: 'Post not found' });
      return;
    }

    const comment = await prisma.comment.create({
      data: {
        content,
        postId: String(req.params.id),
        userId: req.user!.userId,
      },
      include: {
        user: { select: { id: true, name: true, avatar: true } },
      },
    });

    res.status(201).json(comment);
  } catch (err) {
    console.error('Create comment error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
