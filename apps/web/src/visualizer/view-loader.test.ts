// @vitest-environment jsdom
import {describe,expect,it,vi} from 'vitest';
import {appIsOutdated,retryingLoader} from './view-loader';

describe('D105 retryingLoader',()=>{
 it('downloads again after a failure and keeps the first success',async()=>{
  const load=vi.fn<()=>Promise<string>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce('view').mockResolvedValue('other');
  const get=retryingLoader(load);
  await expect(get()).rejects.toThrow('offline');
  await expect(get()).resolves.toBe('view');
  await expect(get()).resolves.toBe('view');
  expect(load).toHaveBeenCalledTimes(2);
 });
 it('shares one download between callers that ask at the same time',async()=>{
  const load=vi.fn(()=>Promise.resolve(1)),get=retryingLoader(load);
  await Promise.all([get(),get(),get()]);
  expect(load).toHaveBeenCalledTimes(1);
 });
});

const page=(src:string|null)=>{const d=document.implementation.createHTMLDocument('t');if(src){const s=d.createElement('script');s.setAttribute('type','module');s.setAttribute('src',src);d.head.append(s);}return d;};
const served=(html:string,ok=true)=>vi.fn(()=>Promise.resolve({ok,text:()=>Promise.resolve(html)}));
const html=(name:string)=>`<!doctype html><script type="module" crossorigin src="${name}"></script>`;

describe('D105 appIsOutdated',()=>{
 it('is true only when the site now serves a different main script',async()=>{
  const fetcher=served(html('/assets/index-NEW123.js'));
  await expect(appIsOutdated(fetcher,page('/assets/index-OLD456.js'))).resolves.toBe(true);
  expect(fetcher).toHaveBeenCalledWith('/',{cache:'no-store'});
  await expect(appIsOutdated(served(html('/assets/index-OLD456.js')),page('/assets/index-OLD456.js'))).resolves.toBe(false);
 });
 it('answers false whenever it cannot be sure',async()=>{
  // A development page (no built script), a failed request, an error page and a page without a script name.
  const never=vi.fn(()=>Promise.resolve({ok:true,text:()=>Promise.resolve(html('/assets/index-NEW.js'))}));
  await expect(appIsOutdated(never,page('/src/main.tsx'))).resolves.toBe(false);
  expect(never).not.toHaveBeenCalled();
  await expect(appIsOutdated(()=>Promise.reject(new TypeError('Failed to fetch')),page('/assets/index-OLD.js'))).resolves.toBe(false);
  await expect(appIsOutdated(served(html('/assets/index-NEW.js'),false),page('/assets/index-OLD.js'))).resolves.toBe(false);
  await expect(appIsOutdated(served('<p>maintenance</p>'),page('/assets/index-OLD.js'))).resolves.toBe(false);
 });
});
