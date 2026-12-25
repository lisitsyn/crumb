import { embed } from './embed.js';
import { addTag } from './registry.js';

const [name, ...hosts] = process.argv.slice(2);
const file = process.env.TAGS_FILE ?? 'tags.json';
const origin = process.env.STATS_ORIGIN ?? 'https://stats.example.com';

try {
  const id = await addTag(file, name, hosts);
  const { script, image } = embed(origin, id);
  console.log(`Tag ${id} added to ${file}. Paste one of these into every page.\n\nScript tag:\n${script}\n\nImage:\n${image}`);
} catch (error) {
  console.error(`${error.message}\nUsage: npm run tag -- "Blog" blog.example.com www.blog.example.com`);
  process.exitCode = 1;
}
