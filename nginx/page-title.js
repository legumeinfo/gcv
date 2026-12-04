// Serve the same title as the Angular router, including for a crawler reading
// a shared image whose config.json has been replaced since it was built.
import fs from 'fs';

function fromConfig(r) {
  try {
    const config = JSON.parse(
      fs.readFileSync(r.variables.gcv_config_file, 'utf8'),
    );
    const title = config.brand && config.brand.shortTitle;
    if (typeof title === 'string' && title.trim()) {
      return title
        .trim()
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    }
  } catch (error) {
    r.error('Could not load the GCV page title: ' + error);
  }
  return 'Genome Context Viewer';
}

export default { fromConfig };
