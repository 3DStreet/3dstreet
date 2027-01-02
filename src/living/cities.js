/**
 * The Living Cities this app can show, one entry per city.
 *
 * To add a city, add its entry here and run scripts/geo/fetch-living-cities.mjs
 * with --update, which finds its archive in `repo`, checks it and records it in
 * city-releases.js. The slug is the city's name in that repository (cities/<slug>)
 * and is saved in scenes: never change it.
 * Doc: docs/living-city-releases.md.
 */
import { CITY_RELEASES } from './city-releases.js';

const CITIES = [
  {
    slug: 'boston',
    name: 'Boston',
    area: 'Greater Boston',
    maker: 'Philip Anderson',
    homepage: 'https://github.com/RealMithrandir/living-boston',
    repo: 'https://github.com/RealMithrandir/living-boston',
    timeZone: 'America/New_York',
    squares:
      '^(Kenmore|Copley|Harvard|Central|Inman|Kendall|Davis|Union|Porter|Nubian|Post Office|Maverick|Day|Andrew|Edward Everett|Teele|Ball|Magoun|Cleveland|Coolidge|Bowdoin|Scollay|Park Street|Powder House|Winter Hill|Bell)\\b',
    credits:
      'City of Boston Planning Department (PDDL), City of Cambridge GIS, USGS 3DEP, Terrain Tiles (Mapzen, AWS Open Data), MBTA and MassDOT.'
  },
  {
    slug: 'prague',
    name: 'Prague',
    area: 'Greater Prague',
    maker: 'Alaventus team',
    homepage: 'https://prague.alaventus.com/',
    repo: 'https://github.com/HarryMtv/living-prague',
    timeZone: 'Europe/Prague',
    squares:
      '^(Staroměstské|Václavské|Karlovo|Malostranské|Náměstí Míru|Náměstí Republiky|Jungmannovo|Senovážné|Tylovo|Jiřího z Poděbrad|Vítězné|Křižíkovo|Palackého)\\b',
    credits: 'IPR Praha 3D buildings (CC BY 4.0), Terrain Tiles.'
  },
  {
    slug: 'toronto',
    name: 'Toronto',
    area: 'Greater Toronto',
    maker: 'KVishal1012',
    homepage: 'https://github.com/KVishal1012/living-toronto',
    repo: 'https://github.com/KVishal1012/living-toronto',
    timeZone: 'America/Toronto',
    squares:
      "^(Yonge-Dundas|Sankofa|Nathan Phillips|Mel Lastman|St\\. Lawrence|Union|Spadina|Bloor-Yonge|Queen's Park|Harbourfront|Distillery)\\b",
    credits:
      'City of Toronto 3D Massing and Open Data (contains information licensed under the Open Government Licence – Toronto), open elevation data.'
  },
  {
    slug: 'atlanta',
    name: 'Atlanta',
    area: 'Atlanta and the Chattahoochee',
    maker: 'Shubham Deshmukh',
    homepage: 'https://github.com/Shubhs0411/living-atlanta',
    repo: 'https://github.com/Shubhs0411/living-atlanta',
    timeZone: 'America/New_York',
    credits: 'USGS 3DEP, Terrain Tiles (Mapzen, AWS Open Data).'
  },
  {
    slug: 'dc',
    name: 'Washington, DC',
    area: 'Washington, DC',
    maker: 'Ankit Badatala',
    homepage: 'https://github.com/asbadatala/living-dc',
    repo: 'https://github.com/asbadatala/living-dc',
    timeZone: 'America/New_York',
    squares: '^(Lafayette|Freedom|McPherson|Franklin|Pershing)\\b',
    credits:
      'District of Columbia 3D buildings 2024 (DCGIS/OCTO, CC BY 4.0), District of Columbia Office of Planning and CyberCity3D landmarks, USGS 3DEP, Terrain Tiles.'
  },
  {
    slug: 'bay-area',
    name: 'Bay Area',
    area: 'the San Francisco Bay Area',
    maker: 'Andrew Huang',
    homepage: 'https://github.com/andrewjhuang/living-bay-area',
    repo: 'https://github.com/andrewjhuang/living-bay-area',
    timeZone: 'America/Los_Angeles',
    credits: 'USGS 3DEP, Terrain Tiles (Mapzen, AWS Open Data).'
  },
  {
    slug: 'kansas-city',
    name: 'Kansas City',
    area: 'Kansas City',
    maker: 'Benjamin M. Brown',
    homepage: 'https://github.com/benjaminmbrown/living-kansas-city',
    repo: 'https://github.com/benjaminmbrown/living-kansas-city',
    timeZone: 'America/Chicago',
    credits: 'USGS 3DEP, Terrain Tiles (Mapzen, AWS Open Data).'
  },
  {
    slug: 'windsor-essex',
    name: 'Windsor-Essex',
    area: 'Windsor and Essex County, Ontario',
    maker: 'Anshul Karande',
    homepage: 'https://github.com/anshuldotsite/living-windsor-essex',
    repo: 'https://github.com/anshuldotsite/living-windsor-essex',
    timeZone: 'America/Toronto',
    credits: 'USGS 3DEP, Terrain Tiles (Mapzen, AWS Open Data).'
  },
  {
    slug: 'kelowna',
    name: 'Kelowna',
    area: 'Kelowna and the Okanagan, British Columbia',
    maker: 'Living Okanagan (stmorris13-YLW)',
    homepage: 'https://github.com/stmorris13-YLW/living-okanagan',
    repo: 'https://github.com/stmorris13-YLW/living-okanagan',
    timeZone: 'America/Fort_Nelson',
    credits:
      'City of Kelowna, Province of British Columbia and Natural Resources Canada (Open Government Licences), ESA WorldCover and Meta/WRI canopy heights (CC BY 4.0).'
  }
];

export const LIVING_CITIES = CITIES.map((city) => ({
  ...city,
  ...CITY_RELEASES[city.slug]
}));
