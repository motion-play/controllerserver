
import { Room, Client } from 'colyseus';

type Vocabulary = {
  word: string;
  emoji: string;
};

type FallingWord = Vocabulary & {
  id: string;
  x: number;
  y: number;
  speed: number;
};

type GameStatus = 'waiting' | 'playing' | 'finished';

const WORDS: Vocabulary[] = [
  { word: 'APPLE', emoji: '🍎' },
  { word: 'BANANA', emoji: '🍌' },
  { word: 'ORANGE', emoji: '🍊' },
  { word: 'GRAPE', emoji: '🍇' },
  { word: 'STRAWBERRY', emoji: '🍓' },
  { word: 'DOG', emoji: '🐶' },
  { word: 'CAT', emoji: '🐱' },
  { word: 'FISH', emoji: '🐟' },
  { word: 'BIRD', emoji: '🐦' },
  { word: 'RABBIT', emoji: '🐰' },
  { word: 'RED', emoji: '🔴' },
  { word: 'BLUE', emoji: '🔵' },
  { word: 'GREEN', emoji: '🟢' },
  { word: 'YELLOW', emoji: '🟡' },
  { word: 'PINK', emoji: '🩷' },
  { word: 'BALL', emoji: '⚽' },
  { word: 'CAR', emoji: '🚗' },
  { word: 'HOUSE', emoji: '🏠' },
  { word: 'BOOK', emoji: '📘' },
  { word: 'CHAIR', emoji: '🪑' }
];

export class CatchTheWordRoom extends Room {
  // One host plus up to four phone controllers.
  maxClients = 5;

  private hostSessionId: string | null = null;

  private status: GameStatus = 'waiting';
  private catcherX = 0.5;
  private score = 0;
  private target: Vocabulary = WORDS[0];
  private words: FallingWord[] = [];
  private elapsed = 0;
  private remaining = 60;
  private spawnClock = 0;
  private wordCounter = 0;

  onCreate() {
    console.log('CatchTheWordRoom created:', this.roomId);

    this.setMetadata({
      game: 'catch-the-word',
      version: 2
    });

    // Movement is accepted only while the game is running.
    this.onMessage('move', (client, message: { x?: number }) => {
      if (this.status !== 'playing') return;

      if (
        typeof message?.x !== 'number' ||
        !Number.isFinite(message.x)
      ) {
        return;
      }

      this.catcherX = Math.max(
        0.04,
        Math.min(0.96, message.x)
      );
    });

    // Only the host can start the game.
    this.onMessage('start', (client) => {
      if (client.sessionId !== this.hostSessionId) return;
      if (this.status !== 'waiting') return;

      // Require the host and at least one controller.
      if (this.clients.length < 2) {
        client.send('start-error', {
          message: 'Waiting for a controller to connect.'
        });
        return;
      }

      this.startGame();
    });

    // Only the host can return the game to the lobby.
    this.onMessage('restart', (client) => {
      if (client.sessionId !== this.hostSessionId) return;

      this.resetGame();
    });

    this.setSimulationInterval(
      (deltaTime) => this.update(deltaTime),
      50
    );
  }

  onJoin(client: Client) {
    // The first client to join is the host.
    if (!this.hostSessionId) {
      this.hostSessionId = client.sessionId;
      console.log('Host connected:', client.sessionId);
    } else {
      console.log('Controller connected:', client.sessionId);
    }

    console.log('Total clients:', this.clients.length);

    this.sendState(client);
    this.broadcast('game-state', this.snapshot());
  }

  onLeave(client: Client) {
    console.log('Client left:', client.sessionId);

    // If the host leaves, give host control to the next client.
    if (client.sessionId === this.hostSessionId) {
      this.hostSessionId = this.clients[0]?.sessionId ?? null;

      if (this.hostSessionId) {
        console.log('New host:', this.hostSessionId);
      }
    }

    // Return to the lobby if everyone leaves except a host.
    if (this.clients.length < 2 && this.status === 'playing') {
      this.resetGame();
      return;
    }

    this.broadcast('game-state', this.snapshot());
  }

  private startGame() {
    this.score = 0;
    this.elapsed = 0;
    this.remaining = 60;
    this.spawnClock = 0;
    this.wordCounter = 0;
    this.words = [];
    this.catcherX = 0.5;

    this.target = WORDS[
      Math.floor(Math.random() * WORDS.length)
    ];

    this.status = 'playing';

    console.log('Game started:', this.roomId);

    this.broadcast('game-started', {
      duration: 60
    });

    this.broadcast('game-state', this.snapshot());
  }

  private resetGame() {
    this.score = 0;
    this.elapsed = 0;
    this.remaining = 60;
    this.spawnClock = 0;
    this.wordCounter = 0;
    this.words = [];
    this.catcherX = 0.5;

    this.target = WORDS[
      Math.floor(Math.random() * WORDS.length)
    ];

    // Important: reset returns to the lobby.
    // It does not automatically start another round.
    this.status = 'waiting';

    console.log('Game returned to lobby:', this.roomId);

    this.broadcast('game-state', this.snapshot());
  }

  private update(deltaMs: number) {
    // Do absolutely nothing until the host starts the game.
    if (this.status !== 'playing') return;

    if (this.clients.length < 2) {
      this.resetGame();
      return;
    }

    const dt = Math.min(deltaMs / 1000, 0.1);

    this.elapsed += dt;

    this.remaining = Math.max(
      0,
      60 - Math.floor(this.elapsed)
    );

    // Spawn falling words.
    this.spawnClock += dt;

    if (this.spawnClock >= 1.15 && this.words.length < 7) {
      this.spawnClock = 0;

      const vocab = WORDS[
        Math.floor(Math.random() * WORDS.length)
      ];

      this.words.push({
        ...vocab,
        id: `w${++this.wordCounter}`,
        x: 0.08 + Math.random() * 0.84,
        y: -0.06,
        speed: 0.17 + Math.random() * 0.08
      });
    }

    // Move words down the screen.
    for (const word of this.words) {
      word.y += word.speed * dt;
    }

    const catcherY = 0.86;

    // Validate catches on the server.
    this.words = this.words.filter((word) => {
      const caught =
        word.y >= catcherY - 0.025 &&
        word.y <= catcherY + 0.04 &&
        Math.abs(word.x - this.catcherX) < 0.105;

      if (caught) {
        if (word.word === this.target.word) {
          this.score += 10;

          this.target = WORDS[
            Math.floor(Math.random() * WORDS.length)
          ];

          this.broadcast('correct-catch', {
            word: word.word,
            score: this.score
          });
        } else {
          this.broadcast('missed-word', {
            word: word.word,
            target: this.target.word
          });
        }

        return false;
      }

      return word.y < 1.08;
    });

    // End the round.
    if (this.remaining <= 0) {
      this.remaining = 0;
      this.status = 'finished';

      this.broadcast('game-over', {
        score: this.score
      });
    }

    this.broadcast('game-state', this.snapshot());
  }

  private snapshot() {
    return {
      status: this.status,
      started: this.status === 'playing',
      finished: this.status === 'finished',
      target: this.target.word,
      score: this.score,
      words: this.words,
      catcherX: this.catcherX,
      remaining: this.remaining,
      players: this.clients.length,
      hostSessionId: this.hostSessionId
    };
  }

  private sendState(client: Client) {
    client.send('game-state', this.snapshot());
  }
}
