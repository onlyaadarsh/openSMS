const fs = require('fs');
const path = require('path');

const target = path.join(
  __dirname,
  '..',
  'node_modules',
  'react-native-css-interop',
  'dist',
  'runtime',
  'components.js'
);

if (!fs.existsSync(target)) {
  process.exit(0);
}

const original = fs.readFileSync(target, 'utf8');
const needle = `(0, api_1.remapProps)(react_native_1.ImageBackground, {\n    className: "style",\n    imageClassName: "imageStyle",\n});`;

if (original.includes(needle)) {
  const replacement = `// ImageBackground removed: deprecated in React Native 0.88+ (use View + positioned Image).`;
  const updated = original.replace(needle, replacement);
  fs.writeFileSync(target, updated, 'utf8');
  console.log('Patched react-native-css-interop ImageBackground access.');
}
