export const embed = (origin, id) => ({
  script: `<script async src="${origin}/crumb.js" data-tag="${id}"></script>`,
  image: `<img hidden alt="" src="${origin}/${id}.gif" referrerpolicy="no-referrer-when-downgrade"
     onload="import(src.replace(/gif$/, 'js')).catch(() => {})">`,
  swift: `Crumb.start(tag: "${id}", endpoint: URL(string: "${origin}/pixel.gif")!)`,
});
