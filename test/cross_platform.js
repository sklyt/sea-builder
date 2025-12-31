// flat assets

import {release} from "../dist/esm/index.js"

const production = {
entry: 'app/index.js',
  name: 'myapp',
  platforms:  ['linux-x64', 'win-x64'],
  outDir: './dist',
  assets: {
    'config.json': '../config/production.json',
    'README.md': './README.md'
  }
}


release(production)
.then(res => {
    console.log(res)
}).catch(err => console.log(err))