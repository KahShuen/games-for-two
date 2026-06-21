# Games for Two

Two-player online Mastermind for long-distance play.

## Run locally

```bash
cd ~/Documents/games-for-two-new
npm install
npm start
```

Open **http://localhost:3000** in your browser.

## Deploy (GitHub + Render)

Upload this folder to GitHub (without `node_modules`), then connect the repo to [Render](https://render.com) as a **Web Service**:

- **Build command:** `npm install`
- **Start command:** `npm start`

Share the Render URL with your partner. One person creates a room, the other joins with the code.

## How to play

1. Create a room → share the 6-letter code
2. Partner joins with that code
3. Codemaker sets a secret 4-color code
4. Codebreaker guesses (up to 10 tries)
5. Codemaker marks feedback: red = right color & position, white = right color wrong position
6. Roles swap each round
