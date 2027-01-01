import { copyFile, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const jeu = fileURLToPath(new URL('../public/game/', import.meta.url));

export async function copierJeu(dossier, { remplacer = {} } = {}) {
  for (const fichier of await readdir(jeu, { withFileTypes: true })) {
    if (fichier.isFile() && fichier.name.endsWith('.js')) {
      await copyFile(join(jeu, fichier.name), join(dossier, fichier.name));
    }
  }
  await writeFile(join(dossier, 'package.json'), '{"type":"module"}');

  for (const [fichier, remplacements] of Object.entries(remplacer)) {
    const chemin = join(dossier, fichier);
    let source = await readFile(chemin, 'utf8');
    for (const [motif, remplacement] of remplacements) {
      const trouve = motif instanceof RegExp ? source.search(motif) !== -1 : source.includes(motif);
      if (!trouve) {
        throw new Error(`${fichier} — texte introuvable pour le remplacement : ${motif}`);
      }
      source = source.replace(motif, remplacement);
    }
    await writeFile(chemin, source);
  }
}
