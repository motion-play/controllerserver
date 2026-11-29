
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

  private catcherX = 0.5;
  private score = 0;
  private target: Vocabulary = WORDS[0];
  private words: FallingWord[] = [];
  private elapsed = 0;
  private remaining = 60;
  private spawnClock = 0;
  private wordCounter = 0;
  private finished = false;

  onCreate() {
    console.log('CatchTheWordRoom created:', this.roomId);

    this.setMetadata({
      game: 'catch-the-word',
      version: 1
    });

    // Receive movement coordinates from connected controllers.
    this.onMessage('move', (client, message: { x?: number }) => {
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

    // Restart the game.
    this.onMessage('restart', () => {
      this.resetGame();
    });

    // Server-authoritative game loop.
    this.setSimulationInterval(
      (deltaTime) => this.update(deltaTime),
      50
    );
  }

  onJoin(client: Client) {
    console.log(
      'Client joined CatchTheWordRoom:',
      client.sessionId,
      'Total clients:',
      this.clients.length
    );

    this.sendState(client);
  }

  onLeave(client: Client) {
    console.log(
      'Client left CatchTheWordRoom:',
      client.sessionId,
      'Remaining clients:',
      this.clients.length
    );
  }

  private resetGame() {
    this.score = 0;
    this.elapsed = 0;
    this.remaining = 60;
    this.spawnClock = 0;
    this.words = [];
    this.finished = false;
    this.catcherX = 0.5;

    this.target = WORDS[
      Math.floor(Math.random() * WORDS.length)
    ];

    this.broadcast('game-state', this.snapshot());
  }

  private update(deltaMs: number) {
    if (this.finished || this.clients.length === 0) {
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
      this.finished = true;

      this.broadcast('game-over', {
        score: this.score
      });
    }

    // Send the latest game state to all connected clients.
    this.broadcast('game-state', this.snapshot());
  }

  private snapshot() {
    return {
      target: this.target.word,
      score: this.score,
      words: this.words,
      catcherX: this.catcherX,
      remaining: this.remaining,
      finished: this.finished
    };
  }

  private sendState(client: Client) {
    client.send('game-state', this.snapshot());
  }
}
