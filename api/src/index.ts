import express from 'express';
import cors from 'cors';
import http from 'http';
import { Server } from 'socket.io';
import authRouter from './routes/auth';
import communitiesRouter from './routes/communities';
import postsRouter from './routes/posts';
import ridesRouter from './routes/rides';
import tripsRouter from './routes/trips';
import countriesRouter from './routes/countries';
import routingRouter from './routes/routing';

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
});

app.use(cors());
app.use(express.json({ limit: '10mb' }));

app.use((req, res, next) => {
  console.log(`${req.method} ${req.url}`);
  next();
});

app.use('/api/auth', authRouter);
app.use('/api/communities', communitiesRouter);
app.use('/api/posts', postsRouter);
app.use('/api/rides', ridesRouter);
app.use('/api/trips', tripsRouter);
app.use('/api/countries', countriesRouter);
app.use('/api/routing', routingRouter);

app.get('/health', (req, res) => {
  res.send('API is running');
});

io.on('connection', (socket) => {
  console.log('A user connected:', socket.id);

  socket.on('joinRide', (data) => {
    socket.join(`ride_${data.rideId}`);
    console.log(`User ${data.userId} joined ride ${data.rideId}`);
  });

  socket.on('locationUpdate', (data) => {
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
