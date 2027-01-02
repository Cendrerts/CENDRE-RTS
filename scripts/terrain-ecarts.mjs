import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const rapide = process.argv.includes('--rapide');
const dossier = 'docs/issue-505';
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--no-sandbox'],
});

try {
  const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
  await page.route('**/*', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
    const folder = path.endsWith('.png') ? 'assets/tuiles/' : '';
    await route.fulfill({ path: 'public/game/' + folder + basename(path) });
  });
  await page.goto('http://localhost/');
  const { stats, carte } = await page.evaluate(async rapide => {
    const { CendreSim: sim } = await import('/sim.js');
    const terrain = await import('/terrain.js');
    const { W, H, CELL, COLS, walk } = sim;
    const accessoires = terrain.terrainAccessories(sim, sim.create());
    const assets = await terrain.loadTerrainAssets(accessoires);
    function contexte(width, height) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      return canvas.getContext('2d');
    }

    // Le premier bosquet et ses abords, sur des cases entières.
    const gauche = rapide ? 1240 : 0;
    const haut = rapide ? 900 : 0;
    const largeur = rapide ? 400 : W;
    const hauteur = rapide ? 400 : H;
    const masque = contexte(largeur, hauteur);
    masque.translate(-gauche, -haut);
    terrain.paintObstacles(masque, null, assets, sim);
    const pixels = masque.getImageData(0, 0, largeur, hauteur).data;
    // Le bord inclut les deux côtés de chaque transition horizontale ou verticale.
    const stats = { cases: 0, bord: 0, rouges: 0, bleues: 0 };
    const erreurs = [];
    for (let y = 0; y < hauteur; y += CELL) {
      for (let x = 0; x < largeur; x += CELL) {
        const index = (y + haut) / CELL * COLS + (x + gauche) / CELL;
        const libre = walk[index];
        stats.cases++;
        const voisins = [index - COLS, index + COLS];
        if (index % COLS > 0) voisins.push(index - 1);
        if (index % COLS < COLS - 1) voisins.push(index + 1);
        if (voisins.some(i => walk[i] !== undefined && walk[i] !== libre)) stats.bord++;
        let alpha = 0;
        for (let dy = 0; dy < CELL; dy++) {
          for (let dx = 0; dx < CELL; dx++) {
            alpha += pixels[((y + dy) * largeur + x + dx) * 4 + 3];
          }
        }
        const couverture = alpha / (255 * CELL * CELL);
        if (libre ? couverture >= 0.5 : couverture <= 0.2) {
          if (libre) stats.rouges++;
          else stats.bleues++;
          erreurs.push({ x, y, libre });
        }
      }
    }
    if (rapide) return { stats };

    const sol = terrain.createSkirmishTerrain(assets, sim, accessoires);
    const carte = contexte(W / 4, H / 4);
    carte.imageSmoothingQuality = 'high';
    carte.scale(0.25, 0.25);
    carte.drawImage(sol, 0, 0);
    for (const { x, y, libre } of erreurs) {
      carte.fillStyle = libre ? '#ff2020' : '#007aff';
      carte.fillRect(x, y, CELL, CELL);
    }
    return { stats, carte: carte.canvas.toDataURL() };
  }, rapide);
  if (!rapide) {
    await mkdir(dossier, { recursive: true });
    await writeFile(`${dossier}/carte.png`, Buffer.from(carte.split(',')[1], 'base64'));
  }
  console.log(JSON.stringify(stats));
} finally {
  await browser.close();
}
