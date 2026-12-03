import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), 'styles.css'), 'utf8');
it('all style selectors are rooted locally, with no html/body/global token changes',()=>{const rules=[...css.replace(/\/\*[\s\S]*?\*\//g,'').matchAll(/([^{}]+)\{[^{}]*\}/g)].map(m=>m[1].trim()).filter(x=>!x.startsWith('@'));expect(rules.length).toBeGreaterThan(70);for(const rule of rules)for(const selector of rule.split(','))expect(selector.trim().startsWith('.moonlex-word-folders-root')).toBe(true);});
