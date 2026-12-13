# RedZone: a live playoff broadcast for your ESPN fantasy league

RedZone turns your ESPN fantasy football playoffs into a game-day broadcast site. Everyone in the league opens one link
on their phone, laptop or TV and watches every matchup update live, play by play, with brackets, alerts, awards and a
championship ceremony at the end.

![Desktop dashboard](docs/screenshots/desktop-dashboard.png)

| Phone | TV mode |
|---|---|
| <img src="docs/screenshots/mobile-all-games.png" width="260"> | <img src="docs/screenshots/tv-mode.png" width="520"> |

**What you get**

- Live scores for every playoff matchup, updated about every 20 seconds during NFL games, with play-by-play ("Purdy 16-yd TD pass to Kittle, +7.6")
- Your league's real scoring rules, read from ESPN (PPR, 6-point passing TDs, superflex and so on)
- Two brackets: the **Championship** (winners advance) and the **Toilet Bowl** (losers advance, lowest score "wins")
- Optional third-place game and **Kicker Bowl** (5th place, kickers only)
- Alerts (touchdowns, lead changes, upsets, nail-biters), Biggest Play of the Day, weekly awards, standings, team pages
- TV mode for a big screen, a phone layout, and replayable champion and Toilet Bowl ceremonies
- A commissioner page (`/admin`) for tie calls, score corrections, seeds and your league's Hall of Fame
- A clearly labeled **simulated game day** so you can show it off before real games start

---

## Fastest setup: let Claude do it

You need a computer with [Claude Code](https://claude.com/claude-code) (or the Claude desktop app with Claude Code).
Copy the prompt below, **paste your league link where it says to**, and send it. Claude installs what's needed,
configures RedZone for your league, and puts it online on Fly.io. It will stop and ask you to log in to Fly and
to confirm anything that costs money.

Your league link is the address bar when you're on your league's page on ESPN, for example
`https://fantasy.espn.com/football/league?leagueId=123456`.

```text
Set up RedZone, the live fantasy playoff broadcast site, for my ESPN league and put it online on Fly.io.

MY ESPN LEAGUE LINK: <<< PASTE YOUR LEAGUE LINK HERE >>>

Steps:
1. Clone https://github.com/garrettclark14/fantasy-football (or use this folder if it's already the RedZone project).
   Make sure Node.js 20 or newer is installed, then run "npm install".
2. Run: npm run setup -- "<my league link>"
   If ESPN refuses the league because it's private, walk me through finding my espn_s2 and SWID cookies
   (README section "Private leagues"), set them as ESPN_S2 and ESPN_SWID, and run setup again.
3. Show me what setup detected: league name, teams in seed order, the championship and Toilet Bowl
   matchups, and the playoff weeks. Ask me:
   - Is the bracket right? (RedZone runs a 4-team championship and a 4-team Toilet Bowl over two rounds)
   - Do I want the third-place game and the Kicker Bowl (5th place, kickers only)?
   - What should the logo say? (big word + small line, e.g. "SUNDAY" + "LEGENDS FFL")
   Update redzone.config.json with my answers.
4. Run "npm test" and "npm start", then open http://localhost:8787/?feed=sim so I can see the simulated game day.
5. Deploy to Fly.io with "npm run deploy:fly". If the Fly CLI is missing, install it for my operating system.
   Let me do the Fly login and billing myself. Tell me the cost (about $4/month) before deploying.
6. When it's live, give me the site link, the /admin link, and the commissioner token, and tell me where the token is saved.
```

---

## Manual setup (about 15 minutes)

### 1. Get the code and install

Install [Node.js 20+](https://nodejs.org/), then:

```bash
git clone https://github.com/garrettclark14/fantasy-football.git
cd fantasy-football
npm install
```

### 2. Point it at your league

```bash
npm run setup -- "https://fantasy.espn.com/football/league?leagueId=123456"
```

On Windows you can double-click **`SETUP-REDZONE.cmd`** and paste the link instead.

Setup reads your league from ESPN and writes `redzone.config.json` plus a snapshot of your league in `data/fixtures/`.
It prints the teams, the brackets it picked and the playoff weeks. Options:

| Option | What it does |
|---|---|
| `--brand "SUNDAY"` | Big word in the logo (default: first word of your league name) |
| `--sub "LEGENDS FFL"` | Small line under it (default: the rest of the league name) |
| `--kicker-bowl` | Turn on the Kicker Bowl (5th place, kickers only) |
| `--no-third-place` | Turn off the third-place game |
| `--season 2026` | Pick the season (default: the current one) |
| `--app my-league-redzone` | Fly app name, which becomes `https://my-league-redzone.fly.dev` |
| `--dry-run` | Show what it would write, write nothing |

### 3. Try it on your computer

```bash
npm start
```

Open <http://localhost:8787> for the live league and <http://localhost:8787/?feed=sim> for the simulated game day.
On Windows, `START-REDZONE.cmd` does the same. The commissioner token for `/admin` is in `data/runtime/admin-token.txt`.

### 4. Put it online with Fly.io (about $4/month)

1. Install the Fly CLI:
   - Windows (PowerShell): `iwr https://fly.io/install.ps1 -useb | iex`
   - macOS: `brew install flyctl`  ·  Linux: `curl -L https://fly.io/install.sh | sh`
2. Run:

   ```bash
   npm run deploy:fly
   ```

   (Windows: double-click **`DEPLOY-TO-FLY.cmd`**.)

The script logs you in to Fly (a browser opens; Fly needs a card on file), asks for an app name, creates the app and a
1 GB data volume, sets a random commissioner token, deploys, and checks that the site is reading ESPN. It prints your
link and your commissioner token, and saves the token to `.admin-token.txt`. Run it again any time to push updates.
It only creates what's missing.

<details>
<summary>Prefer to run the Fly commands yourself?</summary>

```bash
fly auth login
fly apps create my-league-redzone                 # then set app = 'my-league-redzone' in fly.toml
fly volumes create redzone_data --size 1 --region iad --app my-league-redzone
fly secrets set ADMIN_TOKEN="$(openssl rand -base64 24)" --app my-league-redzone
fly deploy --app my-league-redzone
```

The site keeps one small machine always on (`fly.toml`) so it can poll ESPN during games even when nobody is watching.
Check current prices at <https://fly.io/pricing>.
</details>

Then share `https://<your-app>.fly.dev` with the league. TV mode is at `/tv`.

---

## Getting updates

When a new version is pushed, update your copy and redeploy (your `redzone.config.json` and league data are kept):

```bash
git pull
npm install
npm run deploy:fly
```

Or tell Claude: "Pull the latest RedZone changes, run the tests, and redeploy to Fly." To get an email when updates
ship, open the repo on GitHub and choose **Watch → Custom → Releases**.

---

## Private leagues

If your league isn't viewable publicly, ESPN needs two cookies from a league member's logged-in browser.

1. Log in at <https://fantasy.espn.com> and open your league.
2. Open the browser's developer tools (F12 or right-click, Inspect), go to **Application** (Chrome/Edge) or **Storage** (Firefox), then **Cookies**, then `https://fantasy.espn.com`.
3. Copy the values of **`espn_s2`** (long) and **`SWID`** (looks like `{ABCD-...}`).
4. Before running setup or deploy, set them in your terminal:
   - macOS/Linux: `export ESPN_S2="..." ESPN_SWID="{...}"`
   - Windows PowerShell: `$env:ESPN_S2="..."; $env:ESPN_SWID="{...}"`

`npm run deploy:fly` stores them as Fly secrets. They act like a login to your ESPN account, so never commit them or
share them. RedZone sends them only to ESPN's fantasy API.

---

## Configuration

Everything about your league lives in `redzone.config.json` (made by `npm run setup`). Edit it and restart or redeploy.

```jsonc
{
  "leagueId": 123456,
  "season": 2026,
  "leagueName": "Sunday Legends FFL",
  "brand": "SUNDAY",              // big logo word: "SUNDAY REDZONE"
  "brandSub": "LEGENDS FFL",      // small line under the logo; last word is red
  "timezone": "America/New_York", // for "Biggest Play of the Day"
  "rounds": [                     // NFL weeks in each playoff round (one or two weeks each)
    { "round": 1, "scoringPeriods": [14, 15] },
    { "round": 2, "scoringPeriods": [16, 17] }
  ],
  "championship": { "round1": [[1, 4], [2, 3]], "thirdPlaceGame": true },  // seed pairings, winners advance
  "toilet": { "round1": [[5, 8], [6, 7]], "kickerBowl": false },           // losers advance; lowest final score takes the throne
  "reconcileHours": 36,           // wait this long after the last game for ESPN stat corrections before a round is final
  "tieRule": "commissioner"       // or "higher-seed"
}
```

(The real file is plain JSON without the comments.) Environment variables (Fly secrets or your shell) override the file:

| Variable | Purpose |
|---|---|
| `ESPN_LEAGUE_URL` or `ESPN_LEAGUE_ID`, `ESPN_SEASON` | Which league (handy for Docker without a config file) |
| `LEAGUE_NAME`, `BRAND_NAME`, `BRAND_SUB`, `TIMEZONE` | Names and logo words |
| `ESPN_S2`, `ESPN_SWID` | Private leagues (see above) |
| `ADMIN_TOKEN` | Commissioner password for `/admin` (otherwise one is generated in `data/runtime/admin-token.txt`) |
| `LIVE_POLL_MS` | Poll speed during games, default 20000 (minimum 15000) |
| `DATA_DIR` | Where scores and settings are saved (default `data/runtime`) |

The commissioner page (`/admin`) can also change the playoff weeks, the stat-correction window, the tie rule, the
third-place game and the Kicker Bowl, and it can fix seeds and scores and add past champions to the Hall of Fame.
Every change needs a reason and goes in an audit log.

## Good to know

- **Bracket format:** a 4-team championship (two semifinals, then a final) and a 4-team Toilet Bowl, over two rounds of one or two NFL weeks each. Leagues with 6-team playoffs and first-round byes aren't supported yet. Setup warns you and uses the last two rounds.
- **ESPN only.** RedZone reads ESPN's fantasy data the same way the ESPN site does. ESPN doesn't publish this as an official API, so it can change without notice. The site never invents scores: if ESPN is unreachable it shows the last real data, marked stale.
- **Before your league is set up,** the site runs the simulator on a bundled demo league so you can see everything working.
- **Cost:** Fly.io is about $4/month for one always-on small machine plus a 1 GB volume. You can pause it after the playoffs with `fly scale count 0` and bring it back next year with `fly scale count 1`.

## Other hosting

It's a single Node process with a small data folder, so anything that runs a Docker container with a persistent disk works:

```bash
docker build -t redzone .
docker run -p 8787:8787 -e ADMIN_TOKEN=change-me -e ESPN_LEAGUE_URL="<league link>" -v redzone-data:/app/data/runtime redzone
```

Render, Railway or a home PC with a Cloudflare Tunnel (`cloudflared tunnel --url http://localhost:8787`) all work. Set
`ADMIN_TOKEN` before making it public.

## For developers

```bash
npm run dev          # hot reload: site on :5173, API on :8787
npm test             # unit + integration tests
npm run test:e2e     # Playwright end-to-end tests (desktop + mobile)
npm run typecheck
```

`src/core` is the scoring and bracket engine (pure, no I/O), `src/server` polls ESPN and serves the API, and
`src/client` is the React site. The bundled demo league (`data/fixtures/demo-league.json`) is real ESPN data with team
and owner names replaced, used for tests and the simulator.
