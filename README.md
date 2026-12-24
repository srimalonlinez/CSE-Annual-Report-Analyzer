# CSE Stock Analyzer: multi-user platform (starter)

React + Vite frontend, FastAPI backend, MongoDB (Beanie ODM). Users register, sign in, filter 321 CSE securities by sector, and view Snapshot, Technicals, Forecasts and Info tabs. Analytics are pure Python/NumPy (no paid AI APIs).

> **Data.** The company list has 321 securities (318 above plus JF Packaging, WealthTrust Securities and Janashakthi Limited, listed Nov 2025 to Apr 2026; their sectors are assumed, check against cse.lk): a Jan 2024 list merged with a more recent third-party copy of the CSE list (adds e.g. Cable Solutions, Cargills Bank, Maharaja Foods and secondary securities such as non-voting shares, preference shares and unit funds). Sectors are inferred from company names. There is no demo or simulated data anywhere in the app: a number is shown only when it came from the CSE, otherwise the section says it is not available yet.

## Option A: Docker (easiest)
Requires Docker Desktop.
```bash
cp .env.example .env          # then edit JWT_SECRET
docker compose up --build
```
Open http://localhost:5173, create an account. API docs: http://localhost:8000/docs.
The first start seeds the database (about 30-60 s).

## Option B: Run locally
Requires Python 3.11+, Node 20+, and MongoDB (local install or a free Atlas cluster).
```bash
# backend
cd backend
python -m venv .venv && source .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                                  # set MONGO_URI and JWT_SECRET
uvicorn app.main:app --reload                         # http://localhost:8000

# frontend (new terminal)
cd frontend
npm install
npm run dev                                           # http://localhost:5173
```
MongoDB Atlas: create a cluster, add a database user, allow your IP, and put the `mongodb+srv://...` string in `MONGO_URI`.

## Configuration (backend/.env)
| Variable | Purpose |
|---|---|
| `MONGO_URI`, `DB_NAME` | MongoDB connection |
| `JWT_SECRET` | **Must be long and random in any real deployment** |
| `ACCESS_MINUTES`, `REFRESH_DAYS` | Token lifetimes (15 min / 14 days) |
| `CORS_ORIGINS` | Comma-separated frontend origins |
| `COOKIE_SECURE` | Set `true` when served over HTTPS |
| `AUTO_SEED` | Load the company list (names and sectors only) when the database is empty |

Plan limits (watchlist size per plan) live in `app/core/config.py::PLAN_LIMITS`. Plans are set on `users.plan` (`free`, `investor`, `pro`). Change one by hand in MongoDB until billing exists.

## Project layout
```
backend/app/
  main.py            app + startup (Beanie init, optional seed)
  models.py          User, Company, Price, Watch
  deps.py            auth dependency, require_plan()
  core/              settings, hashing, JWT
  api/               auth, companies (analysis, forecast), watchlist
  analytics/         indicators.py, forecast.py (pure functions, unit-tested)
  seed.py            company list
backend/data/companies.csv   symbol, name, sector (edit to correct sectors or add companies)
backend/tests/       pytest backend/ (run: python -m pytest)
frontend/src/        App.jsx, api.js (in-memory token + refresh cookie), components/
```

## How auth works
Login returns a 15-minute access token (kept in memory by the SPA) and sets a 14-day refresh token in an httpOnly cookie. The SPA calls `/auth/refresh` on load and on any 401. Passwords are hashed with Argon2.

## Real market data and automatic updates
**TradingView is not used.** It has no official API, and its Terms of Use prohibit building products on its content and machine processing of it.

The backend reads the CSE's own public endpoints (`https://www.cse.lk/api/`, `app/ingest/cse.py`). They are undocumented and unofficial, so shapes can change.

### Nothing to run by hand
When the backend is running (`SCHEDULER_ENABLED=true`, the default) a scheduler inside it does everything:
1. **Quotes:** on first start, after any downtime of 26+ hours, and every weekday after the close (15:00 Sri Lanka time), it refreshes real quotes for every company and stores that day's price bar.
2. **History:** companies with fewer than 200 daily sessions are backfilled automatically. The CSE does not document its chart endpoint, so the job first tests the candidate endpoints and periods on one large company, keeps the one that returns the longest daily history, and reuses it. If none works, history still grows by one session per trading day.
3. **Safety:** jobs take a database lease, so several API instances will not run them twice. Failed runs back off for 30 minutes.

Check progress any time at `GET /api/v1/status` (sign in first; or open `/docs`): companies with live quotes, companies with full history, the chosen chart plan, and the last run.

**Hosting requirement:** run the backend as an always-on process (a VPS, Docker host, Fly/Railway/Render paid instance). Hosts that sleep when idle or serverless platforms cannot run the scheduler on time (it catches up when the server wakes, but data is stale until then). Run MongoDB as Atlas or a persistent volume.

### Optional CLI (from `backend/`; Docker: `docker compose exec backend <command>`)
```bash
python -m app.ingest.run probe ACL.N0000                       # raw quote, compare with cse.lk
python -m app.ingest.run probe ACL.N0000 --endpoint chartData  # inspect a raw history response
python -m app.ingest.run quotes --limit 3
python -m app.ingest.run backfill --force-plan                 # re-test history endpoints now
python -m app.ingest.run discover --add                        # add securities the CSE reports that you lack
```
- Real-quote fields match the CSE company page (price, previous close, day and 52-week range, volume, trades, turnover, market cap, ASI and S&P SL20 betas). The history endpoints and request parameters were taken from community documentation and could not be tested from the build environment: if `/status` shows `chart_plan: null`, run the two `probe` lines above and send the output to be fixed.
- Switching a company to real data deletes its simulated prices and EPS. EPS-based items (P/E, dividend yield, valuation) show "—" until fundamentals are loaded.
- **Licence:** the unofficial docs say not to use these endpoints for extensive commercial applications without permission. Get a data licence from the CSE before charging users.

## Snapshot page (Snapshot and Financials sub-tabs)
**Snapshot sub-tab:** intra-day chart, day/52-week/YTD ranges, trading activity, capital & size, registry & beta come from the CSE quote. Capital structure, valuation summary, valuation ratios, performance and dividends need financial statements.
**Financials sub-tab:** valuation gauges (P/E, P/B, ROE), EPS trend, financial anatomy, balance sheet DNA, ROE (DuPont) drivers, income statement, balance sheet, cash flow and per-share metrics. All ratios are plain formulas over the stored statements (`backend/app/analytics/fundamentals.py`); there is no AI step.

Notes:
- The intra-day chart is fetched live (cached 60 s) from the CSE's chart endpoint with `period=1`. That period value comes from community documentation and is untested; if it fails, the card says so and shows only the previous close.
- Market share, shares issued, par value and issue date use CSE quote fields when present; fields that are missing show "—".
- Companies with no statements show a "not loaded yet" card. Nothing is made up.

### Load real statements
```bash
python -m app.ingest.run import-financials ael.json
```
`ael.json` format (money in LKR, full units; costs as positive numbers; periods sorted any order; `end` = period end date):
```json
{"symbol": "AEL.N0000", "source": "manual",
 "annual":   [{"label": "FY25", "end": "2025-03-31", "revenue": 49660000000, "cogs": 36810000000, "opex": 3090000000,
               "operating_income": 9760000000, "finance_cost": 0, "pbt": 0, "tax": 0, "net_income": 0, "depreciation": 0,
               "total_assets": 0, "current_assets": 0, "total_liabilities": 0, "current_liabilities": 0, "equity": 0,
               "debt": 0, "cash": 0, "minority_interest": 0, "cfo": 0, "cfi": 0, "cff": 0, "capex": 0, "shares": 0}],
 "quarterly": [{"label": "Q2 26", "end": "2026-09-30", "eps": 4.1, "...": "same fields as annual"}],
 "dividends": [{"year": 2026, "dps": 1.0, "ex_date": "2026-06-26", "pay_date": "2026-07-16"}]}
```
(The numbers above are placeholders for the format only.) On load, the API checks that assets = liabilities + equity and pre-tax profit - tax = net income, and shows a warning on the page when they do not reconcile.
Automatic extraction from CSE annual-report PDFs is not built yet; `import-financials` is the integration point for whatever source you choose.

## Technicals page
Sub-views: **Overview** (sentiment gauge, MA and oscillator ratings, valuation tag, death/golden cross, volume surge, 6M volume trend, RSI), **Averages** (MA rating, Bollinger channel, MA alignment, SMA and VWAP tiles) and **Oscillators** (rating, MACD, ATR, beta, P/E, P/B, EPS, dividend yield). All maths is in `backend/app/analytics/technicals.py` (rule-based, unit-tested, no AI).

- **Signals:** 8 moving-average signals (price vs SMA/EMA over the timeframe's windows, plus SMA 50 and SMA 200) and 11 oscillators (RSI, Stochastic, CCI, ADX, Awesome Oscillator, Momentum, MACD, Stochastic RSI, Williams %R, Bull Bear Power, Ultimate Oscillator). Signals that need more history than is stored are skipped, so counts can be lower on young histories.
- **Rating:** score = (buy - sell) / signals. Neutral within +-0.1, Strong beyond +-0.5. Confidence = the largest group's share of signals.
- **Timeframes** (my definition; adjust `TF` in `technicals.py`): Day = MA windows 3/5/10 and RSI 7; 1M = 5/10/20; 6M = 20/50/100; 1Y = 50/100/200. The Bollinger period is the shortest window (minimum 5). Death/golden cross always compares SMA 50 with SMA 200, and the "new crossover" note appears only on the session it happens.
- **VWAP** is calculated from stored bars over the timeframe's look-back (it shows "—" when volume is zero).
- **Volume surge** = today's turnover versus the 20-session average. **6M volume trend** compares the last 126 sessions with the 126 before (needs 252 sessions).
- **Valuation tag:** P/E below 0.8x the sector reference = UNDERVALUED, above 1.25x = OVERVALUED, otherwise FAIRLY VALUED. It needs real earnings (statements loaded, not sample); otherwise it shows N/A. Sector references are in `analytics/forecast.py`.
- Technicals need 60+ stored sessions; until then the page offers a "Preview layout with simulated prices" button (clearly labelled, never stored).

## Forecasts page
Cards: **Price Forecast** (12-month fan chart with Min / Avg / Max / Current labels, plus Min / Avg / Max estimate tiles) and **Risk Assessment & Targets** (risk score, valuation discount path, probability-weighted bull / base / bear outlook, risk and downside analytics). Maths is in `backend/app/analytics/forecast.py` (Monte Carlo + EPS x P/E, no AI).

- **Fan chart:** 1,000 simulated price paths (geometric Brownian motion, volatility from the last year, drift = risk-free rate). Min / Max = 10th / 90th percentile at 12 months, Avg = mean. It measures uncertainty, it does not predict the price, and the screen says so. The subtitle reads "Statistical model" rather than "AI model" because no AI is used.
- **One valuation framework:** Base value = trailing EPS x 1.05 x target P/E (sector reference, editable). Bull / Base / Bear = EPS growth +20% / +5% / -20% with multiple x1.10 / x1.00 / x0.80, probabilities 30 / 45 / 25. The Base case card, the "BASE" dot and the base value are the same number. Risk-adjusted value = base value x (1 - min(30%, volatility / 4)).
- **Analytics:** Risk-adjusted return = risk-adjusted value / price - 1. Sharpe proxy = (that return - risk-free rate) / volatility. Max expected drawdown = average worst peak-to-trough fall across the simulated paths. Support / resistance = nearest 1-year swing low below / swing high above the price. Risk score = 40% volatility + 30% one-year max drawdown + 30% illiquidity (labels: Low under 34, Medium under 67, High above).
- Needs 60+ stored sessions (until then a labelled "Preview layout with simulated data" button is offered). The valuation path, scenarios, risk-adjusted return and Sharpe need real EPS from loaded financial statements; without them those parts show a "needs earnings" message while the price forecast and risk analytics still work.

## Adding more data
1. Add missing companies to `data/companies.csv` (the CSE's "listed companies" page is the source of truth) and fix sectors against the CSE GICS table.
2. Write an ingestion job that upserts `Price` rows (raw OHLCV) from a source you are licensed to use. Check the CSE's data redistribution terms first.
3. Add a `corporate_actions` collection and adjust prices on read (splits, bonus, rights, scrip) before computing indicators.
4. Set `AUTO_SEED=false`.

## Not included yet (next steps)
Redis cache and rate limiting, automatic financial-statement extraction, email verification and password reset, billing (PayHere) with webhooks, alerts, portfolio/XIRR, admin tools, CI/CD, and a production frontend build served by a static host. Before launch: review the SEC licensing and Sri Lanka Personal Data Protection Act implications with a lawyer.

## Live prices (market hours)

While the market is live (Mon-Fri 09:00-15:00 Sri Lanka time; public holidays are not modelled) the backend refreshes quotes automatically:

- Every ~20 s it requests the CSE `tradeSummary` (all securities in one call) and stores only the securities whose price or volume changed. If that endpoint's shape is not what the parser expects, it falls back to refreshing the companies people are viewing, one `companyInfoSummery` call each.
- `GET /api/v1/companies/{symbol}/live` also refreshes the requested company when its stored quote is older than 15 s. The web app polls it every ~8 s while the tab is visible (60 s when the market is closed).
- **Buy/sell pressure** is an estimate. The CSE's public feed has cumulative volume and the last price, not the order book. When volume grows, the tick rule labels it: price up since the last snapshot = buyer-initiated, down = seller-initiated, unchanged = same side as before. Several trades can fall inside one snapshot. Real order-book depth needs a licensed CSE data feed.
- `LIVE_ENABLED=false` turns the loop off. `GET /api/v1/status` shows `live.mode` (`bulk` or `viewed`), the last cycle time and the last error.
- If a number does not match cse.lk, run `python -m app.ingest.run probe CSLK.N0000` (and `probe X --endpoint tradeSummary`) on your server and compare the raw field names with `normalize_quote` / `parse_trade_summary` in `app/ingest/cse.py`.

## Board of directors and top 10 shareholders (Info tab)

The CSE public feed has no director or shareholder data, so these come from each company's annual report (the board section and the "Twenty Largest Shareholders" table). Nothing is shown until you load it, and the app never invents names.

1. Copy `backend/data/governance.template.json`, fill it from the annual report (one object per company, or a list of objects), and save it as e.g. `data/gov/CSLK.json` (a CSLK example from a third-party aggregator is already there).
2. Run `python -m app.ingest.run import-governance data/gov` (a single file or a folder of `.json` files). Unknown symbols and empty records are skipped and reported.
3. `GET /api/v1/companies/{symbol}/governance` serves it. Holding % uses the report's own figure when you give `pct`, otherwise shares / shares issued; it stays blank if neither is known. Director `type` is `Executive`, `Non-Executive` or `Independent Non-Executive`.


## Real data from CSE reports (no demo data)

Everything shown comes from the CSE. Prices and the live feed are described above. The rest is read from what the CSE publishes, automatically, by the same in-process scheduler (no commands needed once hosted):

| Data | Source | Schedule |
|---|---|---|
| Board of directors | `companyProfile` (`infoCompanyDirector`) | weekly |
| Dividends (record dates, amounts) | `approvedAnnouncement`, cash dividend category | daily |
| Financial statements, dividend per share mentions, top shareholders | the PDFs listed by `getFinancialAnnouncement`, downloaded from `cdn.cse.lk` | daily, 25 files per run |

Statements are read with simple label matching, then **checked**: the balance sheet must balance, profit cannot exceed revenue, and the company name must appear on the first pages. A report that fails a check is logged as `rejected` in the `report_log` collection and nothing from it is stored. Interim reports are used only when the first column is a single quarter ("three months ended"); cumulative periods are skipped.

**Important: the endpoint names and response keys come from third-party notes on the CSE's unofficial API and were not tested against the live site.** Before relying on this:

1. `python -m app.ingest.run probe-reports` prints the raw responses. If a key differs, change it in `app/ingest/reports.py` (`items_of(... keys)`, `parse_directors` in `app/analytics/reports.py`).
2. `python -m app.ingest.run parse-pdf URL_OR_FILE` shows what would be extracted from one report. Compare it with the PDF for a few companies in different sectors (banks and insurers lay their statements out differently and may be rejected).
3. `python -m app.ingest.run sync-reports --limit 5` runs it once; then look at `report_log` for `ok` / `rejected` / `skipped` and the reason.

`import-financials` and `import-governance` still exist for filling gaps by hand. The CSE terms apply to automated downloads; get a data licence before charging users.


## Hosting (production)

One small Linux server (about 2 GB RAM) is enough. Docker and a domain name pointing at the server are the only requirements.

```bash
git clone <your repo> && cd <repo>
cp prod.env.example .env.prod        # set DOMAIN and a random JWT_SECRET
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
```
Caddy gets an HTTPS certificate for `DOMAIN` by itself. MongoDB is not exposed to the internet. Open ports 80 and 443 only.

### Nothing to run by hand afterwards
The backend schedules its own work while it runs:

| Job | When | What |
| --- | --- | --- |
| quotes | after each market close | prices for every company |
| live | every ~20 s in market hours | prices on the open page |
| history | until complete, then daily | daily price bars |
| reports | every 3 hours, 40 reports per run | CSE quarterly and annual report PDFs → statements, top shareholders |
| directors | weekly | board of directors |
| dividends | every 20 hours | dividend announcements |

The first days fill the report backlog (about 1,800 reports a year, roughly 320 a day). After that only newly published reports are processed. A report that the parser could not read is logged in `report_log`; when the parser is improved in a new release (`PARSER_VERSION` in `app/analytics/reports.py`), those reports are retried automatically after you redeploy.

### Backups and updates
```bash
docker compose -f docker-compose.prod.yml exec mongo mongodump --archive --gzip > backup-$(date +%F).gz   # daily, e.g. from cron
git pull && docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build                    # update
```

### Before you charge anyone
- Test from the server first: `docker compose -f docker-compose.prod.yml exec backend python -m app.ingest.run quotes --limit 3`. The CSE endpoints are unofficial, and a data-centre address may be treated differently from your home connection.
- The CSE data and the report PDFs have licence terms; get CSE's written permission for commercial redistribution.
