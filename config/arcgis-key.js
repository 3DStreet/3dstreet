// This browser token is public at runtime. Keep it out of version control
// and never silently reuse the localhost key in staging or production.
const fs = require('node:fs');
const path = require('node:path');
const { parseEnv } = require('node:util');

module.exports = function arcgisKey(environment) {
  if (process.env.ARCGIS_API_KEY) return process.env.ARCGIS_API_KEY;
  const filename = environment ? `.env.${environment}.local` : '.env.local';
  const file = path.join(__dirname, filename);
  if (!fs.existsSync(file)) return '';
  return parseEnv(fs.readFileSync(file, 'utf8')).ARCGIS_API_KEY || '';
};
