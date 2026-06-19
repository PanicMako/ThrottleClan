import { Router, Response } from 'express';
import { authenticateJWT, AuthRequest } from '../middleware/auth';

const router = Router();

function toPoint(p: any): { lat: number; lon: number } {
  if (p.lat !== undefined && p.lon !== undefined) return { lat: Number(p.lat), lon: Number(p.lon) };
  if (p.latitude !== undefined && p.longitude !== undefined) return { lat: Number(p.latitude), lon: Number(p.longitude) };
  throw new Error('Invalid coordinate format. Use {lat, lon} or {latitude, longitude}');
}

router.post('/route', authenticateJWT, async (req: AuthRequest, res: Response) => {
  try {
    const { start, end, waypoints, profile } = req.body;

    if (!start || !end) {
      res.status(400).json({ error: 'Start and end are required' });
      return;
    }

    const startP = toPoint(start);
    const endP = toPoint(end);

    const coords = [`${startP.lon},${startP.lat}`];
    if (Array.isArray(waypoints)) {
      for (const wp of waypoints) {
        const p = toPoint(wp);
        coords.push(`${p.lon},${p.lat}`);
      }
    }
    coords.push(`${endP.lon},${endP.lat}`);

    const coordStr = coords.join(';');
    const osrmProfile = profile || 'driving';
    const url = `https://router.project-osrm.org/route/v1/${osrmProfile}/${coordStr}?overview=full&geometries=geojson&steps=true`;

    const response = await fetch(url);
    if (!response.ok) {
      res.status(502).json({ error: 'OSRM request failed' });
      return;
    }

    const data = await response.json();

    if (data.code !== 'Ok' || !data.routes || data.routes.length === 0) {
      res.status(400).json({ error: 'No route found' });
      return;
    }

    const route = data.routes[0];
    res.json({
      coordinates: route.geometry.coordinates.map((c: number[]) => ({ lon: c[0], lat: c[1] })),
      distance: route.distance,
      duration: route.duration,
      legs: route.legs,
    });
  } catch (err) {
    console.error('Routing error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
