import express from 'express';
import cors from 'cors';
import http from 'http';
import { Server } from 'socket.io';
import tripsRouter from './routes/trips';
import authRouter from './routes/auth';
import groupsRouter from './routes/groups';
import postsRouter from './routes/posts';

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
  },
});

app.use(cors());
app.use(express.json({ limit: '10mb' }));

app.use((req, res, next) => {
  console.log(`${req.method} ${req.url}`);
  next();
});

// Routes
app.use('/api/auth', authRouter);
app.use('/api/trips', tripsRouter);
app.use('/api/groups', groupsRouter);
app.use('/api/posts', postsRouter);

app.get('/health', (req, res) => {
  res.send('API is running');
});

// Socket.IO for live tracking
io.on('connection', (socket) => {
  console.log('A user connected:', socket.id);

  socket.on('joinRide', (data) => {
    socket.join(`ride_${data.rideId}`);
    console.log(`User ${data.userId} joined ride ${data.rideId}`);
  });

  socket.on('locationUpdate', (data) => {
    // Broadcast location to everyone else in the ride
    socket.to(`ride_${data.rideId}`).emit('locationUpdate', data);
  });

  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);
  });
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
