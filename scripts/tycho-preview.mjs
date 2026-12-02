// previewOf returns the preview of a TyCHO page, shown on the stage of the tycho page. the viewer of the
// page is set to the controls of a slide (minimal="slide"), to start playing on load (autoplay), and to
// hide the export button (noexport). an attribute already set on the viewer is kept. null is returned
// for a page whose viewer is made in a script, since a tag to change is not found in such a page
export function previewOf(html) {
  for (const match of html.matchAll(/<script\b[^>]*>[\s\S]*?<\/script\s*>|<tycho-viewer\b([^>]*)>/gi)) {
    if (match[1] === undefined) continue;
    const attributes = match[1];
    const missing = [
      [/\bminimal\s*=/i, 'minimal="slide"'],
      [/\bautoplay\b/i, 'autoplay'],
      [/\bnoexport\b/i, 'noexport'],
    ].filter(([present]) => !present.test(attributes));
    if (missing.length === 0) return html;
    const tag = `<tycho-viewer${attributes.trimEnd()}${missing.map(([, attribute]) => ` ${attribute}`).join('')}>`;
    return html.slice(0, match.index) + tag + html.slice(match.index + match[0].length);
  }
  return null;
}

// pickPreview returns the preview of a demo. the file <slug>-preview.html of the release is taken unchanged.
// without it, the slide variant, or else the page, is set by previewOf, and is taken unchanged when previewOf
// returns null
export function pickPreview({ preview, slide, page }) {
  if (preview !== undefined) return preview;
  const source = slide ?? page;
  return previewOf(source) ?? source;
}
