# FitBite

A multipage fitness web app: plain HTML, CSS and JavaScript. There's no build step and nothing to install.

| Page | File | What it does |
|---|---|---|
| Profiles | `profiles.html` | "Who's using FitBite?" screen. Create, pick, rename, recolour or delete profiles. Each one has its own data. |
| Home | `index.html` | Your companion (plant, tree or pet), the daily check-in, today's water, calories, steps and treat credit, the craving of the day, and a quick craving box. |
| Craving Swapper | `swapper.html` | Type a craving and get a **healthier alternative** and a **lighter way to enjoy the real thing**. Diet filters (vegetarian, vegan, high protein, low sugar, budget), a "how are you feeling" mood picker, a hunger check (1-5) before the swap, Indian favourites, rupees saved, treat credit, recipes, and a craving journal. |
| Water | `water.html` | Goal from weight, activity and **live weather** (Open-Meteo). Drink types, today's log, week/month chart, streak, and browser-notification reminders with quiet hours. |
| Food & BMI | `tracker.html` | BMI and calorie target, a meal log (breakfast, lunch, dinner, snacks) with protein, carbs and fat, a week/month calorie chart, and a weight log with a goal line. |
| Habits | `habits.html` | Sleep and step logging with goals and charts, the daily check-in and its history. |
| Planner | `planner.html` | A weekly meal plan from your saved swaps plus everyday staples, an auto-fill button, a grocery list grouped by aisle (tick off, copy, print), and a recipe book. |
| Progress | `progress.html` | Week/month charts for water, calories and weight, streaks, badges, credit and savings, and craving-journal trends (how many cravings were boredom). |
| Saved Swaps | `saved.html` | Search and filter saved swaps, open recipes, mark ones you tried, add notes, plan them, export or delete. |
| Settings | `settings.html` | Light, dark or match-device theme, companion name, diet filters, backup download and restore, install as an app. |

## How to open it

- **Simplest:** double-click `index.html` to open it in your browser.
- **In VS Code:** install the *Live Server* extension, right-click `index.html`, and choose **Open with Live Server**. Pages reload when you save a file.

The first time you open FitBite, you create a profile. To switch profiles, use the name chip at the top right.
Each profile's data (body details, water log, food log, saved swaps) is kept separately in the browser's `localStorage`, under keys starting `fitbite:u:<profileId>:`. It stays on your computer, in that browser.
Note: the double-click (`file://`) version and the Live Server version store data separately.

## Layout (version 2.1)

- The menu has four main tabs: **Home**, **Swap** (Swapper, Saved, Planner), **Track** (Food & BMI, Water, Habits) and **Me** (Progress, Settings). The pages of the current tab show as a small row under the header. On a phone the four tabs move to a bar at the bottom of the screen.
- Home is a "Today" screen: calories left, water (with a +250 ml button) and one swap for today. Your companion, the daily check-in, steps and treat credit are under "More for today", which remembers whether you left it open.
- The menu is defined once, in `GROUPS` at the top of `js/ui.js`.

## What's new in version 2

- **Craving credit and debt.** Healthier swap +10, lighter real thing +5, skipping a craving you weren't hungry for +8. A real treat costs 25. Spend more than you have and you are in "craving debt", which later swaps pay off.
- **Rupees saved.** Every swap in the library has rough Indian prices, so each choice shows what it saves, with a running total.
- **Craving journal.** Before the swap you rate your real hunger 1-5. Ratings of 1-2 (or feeling bored) count as boredom, and Progress shows how many of your cravings were boredom.
- **Regional swaps.** Samosa, vada pav, jalebi, pani puri, pakora, Indian sweets, chole bhature, pav bhaji, biryani, Maggi, kachori, butter chicken, masala dosa, kulfi and chaat, plus about 35 Indian foods in the calorie database.
- **Companion collection.** Pick a companion with the Companions button on its card: Basil, Kitten and Bonsai to start, then Cactus (6 growth), Sunflower (20), Turtle (40), Mango tree (75) and Bunny (120) unlock as you grow. All companions share one growth total, so switching never loses progress. Rename the current one in Settings.
- **Growth for every bit of progress.** Each goal is worth up to 1 growth a day (water, meals logged, a swap, check-in, moving, sleep). Water, steps and sleep count by share, so half your water goal is +0.5 straight away. The drawing grows smoothly between stages (new leaves unfurl, ears and tails get longer), the card shows today's growth on each goal chip, and it tells you how much your companion grew since you last looked. Days with no progress make it droop and fade; good days bring it back.
- **Streaks and badges** for water, meals, check-ins, swaps, steps and sleep.
- **Dark mode** of the Plum Executive theme (moon button in the header, or Settings).
- **Offline app.** When FitBite runs through its server (Start-FitBite.bat), it caches itself, works without internet, and can be installed from the browser menu.

## The shared agent skill

Every page goes through one module, `js/skill.js`. Pages never call suggestion logic directly. They call:

```js
FitBite.skill.swapCraving('pizza')
FitBite.skill.waterGoal({ weightKg, activity, climate })
FitBite.skill.waterTip({ consumedMl, goalMl, hour, entries })
FitBite.skill.bodyInsight({ bmi, bmiCategory, target, tdee, goal, consumedKcal, foods })
FitBite.skill.savedSummary(swaps)
FitBite.skill.swapCraving('samosa', { diet: ['veg'], mood: 'bored', hunger: 2 })
FitBite.skill.moodCravings('stressed')
FitBite.skill.cravingOfDay({ hour, diet, recent })
FitBite.skill.recipe(name, how)
FitBite.skill.planWeek({ options, diet, start })
FitBite.skill.groceryList(items)
FitBite.skill.dailyCheckin({ mood, energy, sleepHours, yesterday, streak })
FitBite.skill.progressInsight({ water, kcal, weight, sleep, steps, journal, savings })
FitBite.skill.petStatus({ name, kind, family, stage, health, today, parts, growthToday })
```

Everything works without an AI key: the built-in provider answers every task. With the AI server running, only things you ask for go to the AI (swaps, the Ask FitBite chat, unknown foods, recipes the built-in book doesn't have, the daily check-in tip and mood advice). Swaps, recipes and the price and diet data for the built-in provider live in `js/providers/swap-data.js`; the data layer (logs, credit, streaks, badges, the companion) is `js/data.js`; the companion drawings are in `js/pet.js`.

The skill passes each task to the **active provider**, checks that the answer has the right shape, and falls back to the built-in provider if something goes wrong. The text in each page's blue "coach" box comes from the skill.

```
pages ──> js/skill.js ──> provider (config.js picks one)
                          ├─ js/providers/builtin.js      offline rules + a craving library (default)
                          └─ js/providers/ai-provider.js  calls your AI endpoint
```

## The FitBite agent

- **Ask FitBite** (the button at the bottom right of every page): type in plain words and the agent does the work for you.
  - "2 eggs and toast for breakfast" logs each food with estimated calories.
  - "Drank 500 ml water" or "had a latte" logs it in the water tracker. Drinks with calories go into the food log too.
  - "I weigh 68 kg" updates your weight, so your BMI, calorie target and water goal update with it.
  - "Craving pizza" finds a swap and opens it.
  - "Open water" opens that page.
  - "Slept 7 hours" and "Walked 6000 steps" log your habits.
  - "I'm stressed" (or bored, tired, low...) gets a short tip and a non-food idea.
  - "How many calories left?", "How much water should I drink?" and "How much credit do I have?" answer from your own data.
- **Calorie auto-fill:** on BMI & Calories, typing a food fills in its calories and meal, and shows the breakdown. You can still type your own number.
- The agent decides what to do through the shared skill (`agentCommand`, `estimateFood`). `js/agent.js` checks every action before it runs, so bad AI output can't write junk into your data.
- Without AI, it uses the built-in food database (`js/providers/food-data.js`, about 140 foods including Indian staples). Foods it doesn't know are flagged so you can enter their calories yourself.

## Turning on real AI

**Easiest way:** put your key in a file called `.env` in the FitBite folder (one line, for example `GEMINI_API_KEY=your-key`), then double-click **Start-FitBite.bat**. It starts the AI server and opens FitBite in your browser. The first time, it also adds a **FitBite** shortcut to your Desktop. Keep the black window open while you use the app, and close it to stop.
Double-clicking `index.html` still works, but it uses the built-in agent without AI.

The server in `server/server.mjs` serves the app and sends each agent task to an AI model. Your key stays on your computer and is never sent to the browser.
If the AI is slow, down, out of free quota, or the key is wrong, FitBite falls back to built-in suggestions on its own.

### Free option: Google Gemini

1. Install [Node.js](https://nodejs.org) (the LTS version).
2. Go to [Google AI Studio](https://aistudio.google.com/app/apikey), sign in with a Google account, and click **Create API key**. Copy the key. No card is needed for the free tier.
3. In VS Code, open the FitBite folder, then open a terminal (**Terminal > New Terminal**) and run:

   ```powershell
   $env:GEMINI_API_KEY="paste-your-key-here"
   npm start
   ```

4. Open **http://127.0.0.1:8787** in your browser. The footer should say "AI model (ai)".

   If PowerShell says "running scripts is disabled", run `node server/server.mjs` instead of `npm start`.

Good to know:
- To save your free quota, opening pages never calls the AI. Tips, the water goal and summaries use built-in logic. The AI is used only when you search the Craving Swapper, send a message to Ask FitBite, or type a food the built-in list doesn't know (once you stop typing).
- The free tier has daily and per-minute limits (see [AI Studio rate limits](https://aistudio.google.com/rate-limit)). When you hit one, FitBite uses built-in suggestions until it resets.
- On the free tier, Google may use what you send to improve its products. Don't type anything private into the agent.
- The default model is `gemini-3.8-flash`. If Google renames it, set another free Flash model from AI Studio, for example `$env:GEMINI_MODEL="gemini-3.6-flash"`.
- You set `$env:` keys once per terminal window. Set the key again if you open a new terminal.

### Paid option: Claude

Get an API key at [console.anthropic.com](https://console.anthropic.com) (billed per request), then run:

```powershell
npm install
$env:ANTHROPIC_API_KEY="sk-ant-..."
npm start
```

If both keys are set, Gemini is used. Set `$env:AI_PROVIDER="claude"` to choose Claude. `CLAUDE_MODEL` changes the Claude model (default `claude-opus-5-5`).

### Other settings

- `PORT` changes the port (default 8787).
- `HTTPS_PORT` changes the secure phone port (default `PORT` + 1, so 8788). See Phone access below.
- Opening `index.html` directly, or through the phone link, always uses the built-in agent.
- `FITBITE_ALLOWED_HOSTS` (comma separated) adds host names the server answers to, for example `my-pc.local`. Your PC's own IP addresses and `localhost` are always allowed.
- `FITBITE_AI_PER_MIN` (default 20) and `FITBITE_FOODS_PER_MIN` (default 30) cap AI calls and food searches per minute, so a stuck page can't use up the free limits.
- To add another AI provider, write a function like `runGemini()` in `server/server.mjs`. It gets `{ task, input, schema }` and returns JSON in the shape `schema.output` describes. Each task's schema is in `js/schemas.js`, which the pages and the server both read.

### Phone access

FitBite also listens on your Wi-Fi (turn this off with `FITBITE_LAN=0` in `.env`). Windows may ask to allow Node.js on private networks the first time: allow it.

- **Use the whole app on your phone:** Settings > Use FitBite on your phone shows a QR code. The page it opens (`phone.html`) has you install FitBite's own certificate once, then opens FitBite at `https://<PC-IP>:8788`. Over https the phone can install FitBite, use it offline and scan barcodes with the camera. The phone keeps its own data; move data with Settings > Backup.
- **The certificate:** `server/certs.mjs` makes a small certificate authority ("FitBite local CA") and a certificate for this PC's Wi-Fi addresses, kept in `data/` (never served, never shared). The CA is limited to home-network addresses and `localhost`/`.local`, so it cannot vouch for any real website. A new address (new Wi-Fi) gets a new certificate automatically; the phone does not need to install anything again. Delete `data/fitbite-ca.*` to start over (the phone then needs the new certificate).
- **Step sync:** Habits > Sync steps from your phone shows a QR code. The phone page (`sync.html`) sends daily step totals: typed, from an export file, or by an iPhone Shortcut. The PC page pulls them every minute. Synced steps are stored in `data/step-sync.json`.
- Over plain http, other devices only get `phone.html`, `sync.html` and the certificate. Pulling synced steps and the phone addresses are PC only.

### Workouts

Habits > Workouts logs exercise (walk, run, gym, yoga, sport and more). Calories are the extra burned above resting, worked out from your weight with standard MET values (`FitBite.data.workouts`). They raise that day's calorie budget on Food & BMI, together with steps above your usual activity level (`FitBite.data.kcalTarget`). Walks and runs are not added on days your steps are logged, so they are not counted twice. Ask FitBite understands "30 min yoga" or "played badminton for an hour".

### Security

- The server only serves the app's own files (`*.html`, `sw.js`, the manifest, `css/`, `js/`, `icons/`). `.env`, `server/`, `test/`, `node_modules/` and any hidden file always answer 404, including Windows tricks such as `/%5C.env`.
- It only answers requests addressed to this PC (blocks DNS-rebinding pages), refuses API calls from other websites, and only accepts JSON on `/api/skill`.
- The browser sends only `{ task, input }`. The prompt for each task comes from `js/schemas.js` on the server, so the endpoint can't be used to ask the AI anything else.
- Responses carry a Content-Security-Policy (`script-src 'self'`), so never add inline `<script>` blocks or `onclick=` attributes to pages.
- Backup files are cleaned on restore (plain data only, long text cut).

## Developer notes

- `npm test` runs the server tests in `test/` (no key or internet needed).
- `npm run build-sw` rewrites the file list and version in `sw.js`. `Start-FitBite.bat` and `npm start` run it automatically, so new or changed files reach offline mode.
- The built-in coach is three files: `builtin.js` (swaps, water, planner, check-in, progress, companion), `builtin-food.js` (calorie estimator and meal logger) and `builtin-agent.js` (Ask FitBite; registers the provider). The meal logger's food search and barcodes are in `js/pages/meal-search.js`.
- `food-data.js`, `swap-data.js` and the three `builtin*.js` files (about 200 KB) load only on Swap, Planner and Food & BMI. Other pages load them the first time the built-in coach is needed (`FitBite.skill.ready()`).
- Settings > Storage shows how much of the browser's roughly 5 MB FitBite uses. If a save fails because storage is full, the app says so instead of losing the entry. After 7 days without a backup, FitBite reminds you once a day.

## Assumptions in this first version

These are guesses that are easy to change:

- Calorie numbers in the craving library are rough typical-portion estimates (`js/providers/builtin.js`).
- Water goal = weight × 33 ml, plus extra for activity and hot weather, kept between 1.5 and 5 L. Tea and juice count 90%, soda 85% and coffee 80%.
- Calorie target uses Mifflin-St Jeor: −500 kcal/day to lose, +300 kcal/day to gain, and never below 1,200 (female) or 1,500 (male). If sex isn't given, it uses the midpoint.
- Profiles are local to one browser. There are no passwords or PINs, no cloud sync, and at most 6 profiles. A real backend would be needed to use the same profile across devices.
- The food database uses typical portions (for example, a bowl is about 300 g and a glass about 250 ml). Treat its numbers as estimates.
- Reminders fire while any FitBite page is open (or the installed app is running). Browsers can't send them when FitBite is fully closed without a push server.
- Live weather needs your location (browser permission) or a city name, and an internet connection. If either is missing, the goal uses mild weather. Extra water: +250 ml from 27 C, +500 from 30 C, +750 from 34 C, +1,000 from 38 C, plus 250 when it is also humid (capped at +1,000).
- Prices are rough typical Indian prices for comparison. "Budget" means about ₹60 or less. "Vegetarian" means no meat, fish or egg.
- Macros come from the food database. Foods without macro data use a 20% protein, 50% carbs, 30% fat estimate (marked "estimated"). Macro targets are 25% protein, 45% carbs, 30% fat of your calorie target.
- Backups are per profile. Restore either merges with what is there or replaces this profile's data.
- Water amounts are in ml only. The BMI page supports both metric and imperial.

## Meal logger (Food & BMI, v2.2)

The calorie tracker logs food meal by meal (Breakfast, Lunch, Snacks, Dinner), each with its suggested share of your daily budget (25 / 35 / 10 / 30 percent).

- **Describe:** type a meal the way you would say it ("2 idli, 1 katori sambar and a filter coffee"). Gemini splits it into foods with portions, calories, protein, carbs, fat and fibre (skill task `parseMeal`).
- **Photo:** snap or pick a photo of your plate. It is shrunk to 1024 px in the browser and read by Gemini vision (skill task `photoMeal`). Needs the server; there is no offline photo reading.
- **Recent and Favourites:** re-add foods from the last 30 days, or ones you starred.
- **Check portions:** before saving, change the quantity or the unit (piece, katori, bowl, cup, tbsp, g, ml). Calories and macros scale with the grams. Tap a logged food later to change its portion.
- **Meal rating:** Gemini's short feedback is shown on the meal card. If you change the meal afterwards, a built-in rating (skill task `mealFeedback`) replaces it.
- **Budget ring:** calories left, plus protein, carbs, fat and fibre bars (fibre target 14 g per 1000 kcal). The day arrows let you log or fix earlier days.

When Gemini is unavailable (no key, free-tier limit, offline) typed meals fall back to the built-in food list, and anything it does not recognise asks for calories by hand.

## Food search and barcodes (v2.4)

The Add food sheet has a **Search** tab. It always searches the built-in FitBite food list (works offline). When FitBite runs through Start-FitBite.bat it also searches:

- **USDA FoodData Central** (public domain). Data: U.S. Department of Agriculture, Agricultural Research Service, FoodData Central. Without a key it uses the shared `DEMO_KEY` (about 30 searches an hour). For 1000 an hour, get a free key at https://fdc.nal.usda.gov/api-key-signup and add a line `USDA_API_KEY=your-key` to `.env`.
- **Open Food Facts** for packaged foods (Open Database License; data by Open Food Facts contributors). Type a barcode number and tap Look up, or tap Scan to use the camera (Chrome on Android and some desktops). Open Food Facts allows about 10 searches a minute, so FitBite spaces searches out and caches answers for 6 hours.

Results are per 100 g, or per serving when the packet lists one; change the portion in "Check portions" as usual. The server routes are `GET /api/foods/search?source=usda|off&q=...` and `GET /api/foods/barcode/<digits>`.
