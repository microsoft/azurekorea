const blocks = document.querySelectorAll('pre > code.language-mermaid');

if (blocks.length) {
  import('https://cdn.jsdelivr.net/npm/mermaid@11.14.0/dist/mermaid.esm.min.mjs').then(async ({ default: mermaid }) => {
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'neutral', suppressErrorRendering: true });
    for (const [index, block] of [...blocks].entries()) {
      try {
        const { svg, bindFunctions } = await mermaid.render(`blog-diagram-${index}`, block.textContent);
        const figure = document.createElement('figure');
        figure.className = 'mermaid';
        figure.innerHTML = svg;
        block.parentElement.replaceWith(figure);
        bindFunctions?.(figure);
      } catch (error) {
        console.warn('Mermaid diagram could not be rendered.', error);
      }
    }
  }).catch(error => console.warn('Mermaid could not be loaded.', error));
}