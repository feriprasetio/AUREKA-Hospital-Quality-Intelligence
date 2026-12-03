// Extract display labels only; React renders them as text, not HTML.
export function flowchartTextNodes(code:string){return code.split('-->').map(part=>{const m=/[A-Za-z][\w-]*(?:\[([^\]]+)\]|\(([^)]+)\)|\{([^}]+)\})/.exec(part);return m?(m[1]||m[2]||m[3]||'').trim():''}).filter(Boolean).slice(0,40)}
