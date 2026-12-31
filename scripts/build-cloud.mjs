import {mkdir,copyFile,cp,readFile,writeFile} from 'node:fs/promises';
const files=['image-input.js','share-links.js','capture-settings.html','capture-settings.js','folder-review.js','folders.js','index.html','notes.js','motion.js','app.js','model.js','library-client.js','ai-ui.js','imports.js','styles.css','bookshop.css','narrative.css','imports.css','capture.html','capture.js','capture-api.js','capture.css','manifest.webmanifest','sw.js','login.html','login.js','cloud-session.js'];
await mkdir('dist',{recursive:true});
for(const name of files)await copyFile('web/'+name,'dist/'+name);
await cp('web/assets','dist/assets',{recursive:true});
for(const name of ['app.js','capture.js','capture-settings.js'])await writeFile('dist/'+name,"import './cloud-session.js';\n"+await readFile('web/'+name,'utf8'));
console.log('Cloud static build ready: dist (no environment files included)');
