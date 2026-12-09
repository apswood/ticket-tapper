// Extra WCML North stations beyond Milton Keynes Central (order 14..18) for miner coverage (TICK-P09-05).
// Matches the shape of `appStations` in scripts/miner/app-context.mjs.

export const EXTRA_STATIONS = [
  { name: 'Northampton', crs: 'NMP', route: 'WCML', routes: ['WCML'], order: 14 },
  { name: 'Long Buckby', crs: 'LBK', route: 'WCML', routes: ['WCML'], order: 15 },
  { name: 'Rugby', crs: 'RUG', route: 'WCML', routes: ['WCML'], order: 16 },
  { name: 'Coventry', crs: 'COV', route: 'WCML', routes: ['WCML'], order: 17 },
  { name: 'Birmingham New Street', crs: 'BHM', route: 'WCML', routes: ['WCML'], order: 18 },
];

export const EXTRA_STATION_BY_CRS = new Map(EXTRA_STATIONS.map((s) => [s.crs, s]));
