// Deja el juego terminado en un solo archivo: juego/aguacielo.html. Antes comprueba que no necesite internet.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const html = readFileSync('dist/index.html', 'utf8'), fuera = [];
// lo que el navegador saldría a buscar: archivos aparte, letras, imágenes o pedidos a otro sitio
for (const m of html.matchAll(/<(?:script|img|link|iframe|audio|video|source)\b[^>]*?\b(?:src|href)=["']?([^"'\s>]+)/gi)) if (!m[1].startsWith('data:')) fuera.push(m[1]);
for (const m of html.matchAll(/@import\s+["'(]|url\(\s*["']?(?!data:|#)(https?:)?\/\/[^)]+\)/gi)) fuera.push(m[0]);
if (fuera.length) { console.error('Todavía depende de archivos de afuera:\n' + fuera.join('\n')); process.exit(1); }
mkdirSync('juego', { recursive: true }); writeFileSync('juego/aguacielo.html', html);
console.log(`juego/aguacielo.html · ${(Buffer.byteLength(html) / 1024).toFixed(0)} KB · un solo archivo, funciona sin internet`);
