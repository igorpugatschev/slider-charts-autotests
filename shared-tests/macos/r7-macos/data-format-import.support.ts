


export const context = `const outer=document.querySelector('iframe[name="frameEditor"]');
const frame=outer?.contentDocument?.querySelector('iframe[name="pluginFrameEditor"]');
const win=frame?.contentWindow,doc=frame?.contentDocument;`;
