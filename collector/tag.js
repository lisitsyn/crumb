import { embed } from './embed.js';
import { addTag } from './registry.js';

const [name, ...hosts] = process.argv.slice(2);
const file = process.env.TAGS_FILE ?? 'tags.json';
const origin = process.env.STATS_ORIGIN ?? 'https://stats.example.com';

try {
  const id = await addTag(file, name, hosts);
  const { script, image, swift } = embed(origin, id);
  console.log(`Tag ${id} added to ${file}. For a website, paste the script tag or the image into every page. For an iOS app, use the Swift line.\n\nScript tag:\n${script}\n\nImage:\n${image}\n\nSwift:\n${swift}`);
} catch (error) {
  console.error(`${error.message}\nUsage: npm run tag -- "Blog" blog.example.com www.blog.example.com\n       npm run tag -- "App" com.example.app`);
  process.exitCode = 1;
}
