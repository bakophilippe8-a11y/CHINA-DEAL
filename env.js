const fs = require('node:fs');
const path = require('node:path');
const file = path.join(__dirname, '.env');
if (process.env.CHINA_DEAL_SKIP_ENV !== '1' && fs.existsSync(file)) process.loadEnvFile(file);
