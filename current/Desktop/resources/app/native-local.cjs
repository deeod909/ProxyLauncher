'use strict';
// Resolve only the package shipped alongside this copy, never a parent node_modules.
const fs=require('node:fs'),path=require('node:path');
const dir=path.join(__dirname,'node_modules','koffi');
const binary=path.join(dir,'build','koffi','win32_x64','koffi.node');
if(!fs.existsSync(binary))throw Error('В текущей папке лаунчера отсутствует koffi.node. Распакуйте полную сборку Windows x64 вместе с папкой Desktop.');
module.exports=require(path.join(dir,'index.js'));
