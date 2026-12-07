// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import {DesignList} from './DesignList';
import {DesignProjects,MemoryDesignPort,UNDO_MS} from './design-projects';
import type {DesignMode} from './catalogue';

// D97 Claude-authored UI checks for "My designs" over a memory store with a controlled clock.
let clock=Date.UTC(2026,11,7,12);
beforeEach(()=>{clock=Date.UTC(2026,11,7,12);URL.createObjectURL=vi.fn(()=>'blob:cover');URL.revokeObjectURL=vi.fn();});
afterEach(()=>{cleanup();vi.useRealTimers();});
const img={jpeg:new Uint8Array([0xff,0xd8,1]),width:4,height:3};
const seed=async(items:readonly [string,DesignMode][])=>{
 const store=new DesignProjects(new MemoryDesignPort(),true,{now:()=>clock});
 for(const [name,mode] of items){clock+=60_000;await store.create({name,mode,space:'',photo:img,thumb:img});}
 return store;
};
const show=async(store:DesignProjects,handlers:{onOpen?:(id:string)=>void;onNew?:()=>void}={})=>{
 await act(async()=>{render(<DesignList locale="en" store={store} onOpen={handlers.onOpen??vi.fn()} onNew={handlers.onNew??vi.fn()}/>);});
 return screen.findByTestId('design-list');
};
const names=()=>screen.queryAllByTestId('design-card').map(card=>card.querySelector('strong')!.textContent);

it('empty: a 3-step guide and New design',async()=>{
 const onNew=vi.fn();await show(await seed([]),{onNew});
 expect(screen.getByTestId('design-empty').textContent).toContain('Choose a clear photo of a room, a house front or a garden.');
 expect(screen.getAllByRole('listitem')).toHaveLength(3);
 fireEvent.click(screen.getByRole('button',{name:'New design'}));expect(onNew).toHaveBeenCalled();
 expect(screen.getByRole('heading',{name:/My designs 0 of 10/})).toBeTruthy();
});
it('cards: newest first, search by name, filter by kind, sort by name; a card opens its design',async()=>{
 const store=await seed([['Bedroom · 1 Dec','interior'],['Villa front','exterior'],['Backyard','garden'],['Attic study','interior']]),onOpen=vi.fn();
 await show(store,{onOpen});
 expect(names()).toEqual(['Attic study','Backyard','Villa front','Bedroom · 1 Dec']);
 const card=screen.getAllByTestId('design-card')[0]!;
 expect(card.textContent).toContain('Inside a room · Versions: 1');expect(card.textContent).toContain('Changed 7 Dec 2026');
 fireEvent.change(screen.getByRole('searchbox',{name:'Search designs'}),{target:{value:'  VILLA '}});
 expect(names()).toEqual(['Villa front']);
 fireEvent.change(screen.getByRole('searchbox',{name:'Search designs'}),{target:{value:'zzz'}});
 expect(screen.getByText('No designs match.')).toBeTruthy();
 fireEvent.change(screen.getByRole('searchbox',{name:'Search designs'}),{target:{value:''}});
 fireEvent.click(screen.getByRole('radio',{name:'Inside a room'}));
 expect(names()).toEqual(['Attic study','Bedroom · 1 Dec']);
 fireEvent.click(screen.getByRole('radio',{name:'All'}));
 fireEvent.change(screen.getByRole('combobox',{name:'Sort'}),{target:{value:'name'}});
 expect(names()).toEqual(['Attic study','Backyard','Bedroom · 1 Dec','Villa front']);
 fireEvent.click(screen.getByRole('button',{name:'Open Backyard'}));
 const id=(await store.list({search:'Backyard'}))[0]!.id;
 expect(onOpen).toHaveBeenCalledWith(id);
});
it('rename (1–80 letters), favourite and duplicate',async()=>{
 const store=await seed([['Kitchen','interior']]);await show(store);
 fireEvent.click(screen.getByRole('button',{name:'Rename'}));
 const box=screen.getByRole('textbox',{name:'New name'});
 expect(box.getAttribute('maxlength')).toBe('80');
 fireEvent.change(box,{target:{value:'   '}});
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Save name'}));});
 expect(screen.getByRole('alert').textContent).toBe('Write a name of 1 to 80 letters.');
 fireEvent.change(box,{target:{value:' Rasoi   new '}});
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Save name'}));});
 expect(names()).toEqual(['Rasoi new']);
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Favourite'}));});
 expect(screen.getByRole('button',{name:'Favourite'}).getAttribute('aria-pressed')).toBe('true');
 clock+=1000;
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Duplicate'}));});
 expect(names()).toEqual(['Rasoi new (copy)','Rasoi new']);
});
it('at 10 designs New design and Duplicate are off, with the reason',async()=>{
 await show(await seed(Array.from({length:10},(_,i)=>[`D${i}`,'interior'] as [string,DesignMode])));
 expect((screen.getByRole('button',{name:'New design'}) as HTMLButtonElement).disabled).toBe(true);
 expect(screen.getByText('You have 10 designs, the most this app keeps. Delete one to start a new one.')).toBeTruthy();
 expect(screen.getAllByRole('button',{name:'Duplicate'}).every(b=>(b as HTMLButtonElement).disabled)).toBe(true);
});
it('delete asks first; Undo within 10 s brings it back; otherwise it is removed for good',async()=>{
 const store=await seed([['Hall','interior'],['Porch','exterior']]),porchId=(await store.list({search:'Porch'}))[0]!.id;await show(store);
 vi.useFakeTimers({toFake:['setTimeout','clearTimeout']}); // only the 10 s Undo timer
 const porch=screen.getAllByTestId('design-card')[0]!;
 fireEvent.click(within(porch).getByRole('button',{name:'Delete'}));
 const question=within(porch).getByRole('group',{name:'Delete'});
 expect(question.textContent).toContain('Delete “Porch”? You can undo it for 10 seconds.');
 fireEvent.click(within(question).getByRole('button',{name:'Keep'}));
 expect(names()).toEqual(['Porch','Hall']);
 fireEvent.click(within(porch).getByRole('button',{name:'Delete'}));
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Yes, delete'}));});
 expect(names()).toEqual(['Hall']);
 expect(screen.getByTestId('design-undo').textContent).toContain('“Porch” was deleted.');
 clock+=UNDO_MS-1;
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Undo'}));});
 expect(names()).toEqual(['Porch','Hall']);
 fireEvent.click(within(screen.getAllByTestId('design-card')[0]!).getByRole('button',{name:'Delete'}));
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Yes, delete'}));});
 clock+=UNDO_MS;
 await act(async()=>{vi.advanceTimersByTime(UNDO_MS);});
 await act(async()=>{await Promise.resolve();});
 expect(screen.queryByTestId('design-undo')).toBeNull();
 expect(names()).toEqual(['Hall']);
 expect((await store.list()).map(p=>p.name)).toEqual(['Hall']);
 expect(await store.restore(porchId).then(()=>'restored',(e:{code:string})=>e.code)).toBe('missing');
});
it('Hindi labels',async()=>{
 await act(async()=>{render(<DesignList locale="hi" store={await seed([])} onOpen={vi.fn()} onNew={vi.fn()}/>);});
 expect(await screen.findByRole('button',{name:'नया डिज़ाइन'})).toBeTruthy();
 expect(screen.getByText('अपना पहला डिज़ाइन बनाएँ')).toBeTruthy();
});
