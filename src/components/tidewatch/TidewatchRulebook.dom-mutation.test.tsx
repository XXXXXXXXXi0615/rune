// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function translate(parent: HTMLElement) {
  for (const text of [...parent.childNodes]) {
    if (text.nodeType !== Node.TEXT_NODE) continue;
    const outer = document.createElement('font');
    const inner = document.createElement('font');
    inner.textContent = text.textContent;
    outer.append(inner);
    parent.replaceChild(outer, text);
  }
}

it('proves the legacy mixed Text-node migration fails after translator replacement', async () => {
  const host = document.createElement('div');document.body.append(host);
  const failed = vi.fn();
  const root = createRoot(host, { onUncaughtError: failed });
  await act(async () => root.render(<strong>{2} 星</strong>));
  translate(host.querySelector('strong')!);
  // Same numeric + suffix -> one string transition found in the live error's source diff.
  const error = await Promise.resolve(act(async () => root.render(<strong>★★☆☆☆</strong>))).then(() => null, error => error);
  const errors = error?.errors ?? [error];
  expect(errors.some((item: unknown) => String(item).includes('The node to be removed is not a child'))).toBe(true);
  await act(async () => root.unmount());host.remove();
});

it('owned leaf element replacement survives translator mutation and updates visible copy', async () => {
  const host=document.createElement('div');document.body.append(host);
  const failed=vi.fn();const root=createRoot(host,{onUncaughtError:failed});
  const render=(text:string)=><button><small>ADJUST</small><span key={text}>{text}</span></button>;
  await act(async()=>root.render(render('展開可調設定')));
  translate(host.querySelector('span')!);
  await act(async()=>root.render(render('收起可調設定')));
  expect(host.textContent).toBe('ADJUST收起可調設定');expect(failed).not.toHaveBeenCalled();
  await act(async()=>root.unmount());host.remove();
});
