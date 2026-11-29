import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'colyseus';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { CatchTheWordRoom } from './rooms/CatchTheWordRoom';

const port = Number(process.env.PORT || 2567);
const app = express();
app.get('/health', (_req, res) => res.json({ ok: true, service: 'motionplay-game-server' }));
const httpServer = createServer(app);
const gameServer = new Server({ transport: new WebSocketTransport({ server: httpServer }) });
gameServer.define('catch-the-word', CatchTheWordRoom);
gameServer.listen(port).then(() => console.log(`MotionPlay server listening on ${port}`));
gameServer.onShutdown(() => console.log('MotionPlay game server shutting down'));
