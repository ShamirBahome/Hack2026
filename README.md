# SafeRoute

SafeRoute is a hackathon MVP for safety-first navigation. Instead of only optimizing for the fastest ETA, it ranks route alternatives by safety and shows users why each route is safe, moderate, or dangerous.

## What this MVP includes

- Google Maps-style workflow: enter point A and point B
- Multiple route alternatives from Mapbox Directions API
- Safety color coding for each route:
  - Green: safer route
  - Yellow: moderate safety
  - Red: higher risk
- Priority model based on team requirements:
  1. Safety
  2. Fastest Route
  3. Road Quality
  4. Lighting
  5. Road Population
  6. Eco-Friendly
  7. Help Ready
  8. Urban Population Areas
- Route selection to keep only one route visible on the map
- Simulated real-time updates for safety and traffic changes
- Simulated lit-street points on each route when live lighting data is unavailable

## Stack

- Next.js (App Router) + TypeScript
- Mapbox GL JS for the interactive map
- Mapbox Geocoding + Directions APIs for route data
- Turf.js for geospatial calculations

## Local setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create a local env file:

   ```bash
   cp .env.example .env.local
   ```

3. Add your Mapbox token(s) to `.env.local`:

   ```env
   NEXT_PUBLIC_MAPBOX_TOKEN=your_token_here
   MAPBOX_ACCESS_TOKEN=your_token_here
   ```

4. Run the dev server:

   ```bash
   npm run dev
   ```

5. Open `http://localhost:3000`.

## Notes

- This MVP currently simulates safety-related live signals (lighting/road population drift) to demonstrate the core UX.
- If you later connect real data feeds (traffic, crime reports, lighting infrastructure, SOS proximity), the scoring model in `lib/route-utils.ts` is already structured for extension.
