// Photos live in src/assets/photos/ as photo-<n>.<ext>. photos.json maps each file name
// to {alt, source}: alt is what the photo shows, source is where it came from.
// Render them with astro:assets <Image src={p.src} alt={p.alt} />, which resizes and compresses them.
import info from '../assets/photos/photos.json';

const files = import.meta.glob('../assets/photos/*.{jpg,jpeg,png,webp}', { eager: true });

const number = (file) => Number(/(\d+)/.exec(file)?.[1] ?? Infinity);

/** [{file, src, alt, source}], in photo-number order. */
export const photos = Object.entries(files)
  .map(([path, mod]) => {
    const file = path.split('/').pop();
    return { file, src: mod.default, alt: info[file]?.alt ?? '', source: info[file]?.source ?? '' };
  })
  .sort((a, b) => number(a.file) - number(b.file) || a.file.localeCompare(b.file));
