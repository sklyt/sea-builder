const  { getAsset, isSea } = require('node:sea');


console.log(`Hello, ${process.argv[2] || 'World'}!`);
console.log(`Running from: ${process.execPath}`);
console.log(`Platform: ${process.platform}`);
console.log('Running as SEA!\n');

const configText = getAsset('config.json', 'utf8');
const config = JSON.parse(configText);
console.log('Config:', config);

const readme = getAsset('README.md', 'utf8');
console.log('readme:', readme);

// binary asset (returns ArrayBuffer)
const configBinary = getAsset('config.json');
console.log('Binary size:', configBinary.byteLength, 'bytes');