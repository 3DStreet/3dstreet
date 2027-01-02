/**
 * The Living Cities this app can show, one entry per city.
 *
 * To add a city, add its entry here and run scripts/geo/fetch-living-cities.mjs
 * with --write-catalog, which checks the archive and records its version and
 * coverage in city-releases.js. The slug is saved in scenes: never change it.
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
    archive:
      'https://github.com/RealMithrandir/living-boston/releases/download/city/living-boston-city-35e694572c.tar',
    sha256: '6b3c38f9b165e5ecd8c4075188e9a3e17652448a6e0d37a4854a88ff1e99f398',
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
    archive:
      'https://github.com/HarryMtv/living-prague/releases/download/tiles-v2/living-prague-city-6c945e9806.tar',
    sha256: '89fdb47d59f5d7224fa5497f390bc303a3c8c34ab4febec144497007d1b42c16',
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
    archive:
      'https://github.com/KVishal1012/living-toronto/releases/download/city-f313c3890e/living-toronto-city-f313c3890e.tar',
    sha256: '255fcc8ecdf34aada828ebd2a1a9880bd800763343885e102c04078e2bfaadba',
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
    archive:
      'https://github.com/Shubhs0411/living-atlanta/releases/download/city/living-atlanta-city-0edddb8edb.tar',
    sha256: '0fbaac057cce4a853392293e0097f2d900dbe1a40be13720ac80413686de6e66',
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
    archive:
      'https://github.com/asbadatala/living-dc/releases/download/city/living-dc-city-7c1b9fdf52.tar',
    sha256: '74cfe495e41fb3fa50f7a01826010fc88a62ece4578cb16db147c5b5ec4caccb',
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
    archive:
      'https://github.com/andrewjhuang/living-bay-area/releases/download/tiles-721a15393e/living-bay-area-city-721a15393e.tar',
    sha256: '34ab8d9200a4a5f04531764366dcdeef3ce1a202c9e13dc52123f654dcae18d5',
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
    archive:
      'https://github.com/benjaminmbrown/living-kansas-city/releases/download/city/living-kansas-city-city-236c6fba98.tar',
    sha256: '1be6532f5e917a0fc63e6b878ae11ea6278ce0f65e8ca2ae997ac797bc3ab27c',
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
    archive:
      'https://github.com/anshuldotsite/living-windsor-essex/releases/download/city-e071ab3032/living-windsor-essex-city-e071ab3032.tar',
    sha256: '28229e816f6da8070f89c6454a62b4a006d9be1e55da950f277833bfb3896cef',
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
    archive:
      'https://raw.githubusercontent.com/stmorris13-YLW/living-okanagan/tiles/living-kelowna-city-bf6e420a76.tar.gz',
    sha256: 'ea73b2c83e43b31626c5812794a947978b05a16d6ce53df9e7afd6085a63883b',
    timeZone: 'America/Fort_Nelson',
    credits:
      'City of Kelowna, Province of British Columbia and Natural Resources Canada (Open Government Licences), ESA WorldCover and Meta/WRI canopy heights (CC BY 4.0).'
  }
];

export const LIVING_CITIES = CITIES.map((city) => ({
  ...city,
  ...CITY_RELEASES[city.slug]
}));
