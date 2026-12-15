// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {RoomPhotoPanel} from './RoomPhotoPanel';

// D105: the photo tool's code download can fail (weak network, or a page left open across a site update). The panel
// must offer a working way out instead of a dead message. The real view is replaced by a stand-in component.
afterEach(cleanup);
type View=typeof import('./VisualizerView')['default'];
const Stand=(({file}:{file:File})=><p data-testid="tool">{file.name}</p>) as unknown as View;
const choose=()=>fireEvent.change(document.querySelector('input.viz-file')!,{target:{files:[new File([new Uint8Array(64)],'room.jpg',{type:'image/jpeg'})]}});
const noSessions=()=>Promise.resolve(null);

it('after a failed download, Try again downloads again and opens the tool',async()=>{
 const loadView=vi.fn<()=>Promise<View>>().mockRejectedValueOnce(new TypeError('Failed to fetch dynamically imported module')).mockResolvedValue(Stand);
 const checkOutdated=vi.fn(()=>Promise.resolve(false));
 render(<RoomPhotoPanel locale="en" openSessions={noSessions} loadView={loadView} checkOutdated={checkOutdated}/>);
 choose();
 expect(screen.getByRole('status').textContent).toBe('Loading the photo tool…');
 expect((await screen.findByRole('alert')).textContent).toBe('The photo tool could not load. Check your internet and try again.');
 expect(checkOutdated).toHaveBeenCalledTimes(1);
 fireEvent.click(screen.getByRole('button',{name:'Try again'}));
 expect((await screen.findByTestId('tool')).textContent).toBe('room.jpg');
 expect(loadView).toHaveBeenCalledTimes(2);
 expect(screen.queryByRole('alert')).toBeNull();
});

it('a page older than the site is told to reload, in English and Hindi, and the button reloads',async()=>{
 const loadView=vi.fn<()=>Promise<View>>().mockRejectedValue(new TypeError('Failed to fetch dynamically imported module'));
 const reload=vi.fn();
 const {unmount}=render(<RoomPhotoPanel locale="en" openSessions={noSessions} loadView={loadView} checkOutdated={()=>Promise.resolve(true)} reload={reload}/>);
 choose();
 expect((await screen.findByRole('alert')).textContent).toBe('GharPlan has a new version. Reload the page to open the photo tool. Save your drawing first if you changed it.');
 expect(screen.queryByRole('button',{name:'Try again'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Reload page'}));
 expect(reload).toHaveBeenCalledTimes(1);
 unmount();
 render(<RoomPhotoPanel locale="hi" openSessions={noSessions} loadView={loadView} checkOutdated={()=>Promise.resolve(true)} reload={reload}/>);
 choose();
 expect((await screen.findByRole('alert')).textContent).toBe('GharPlan का नया वर्ज़न आ गया है। फ़ोटो टूल खोलने के लिए पेज दोबारा लोड करें। ड्रॉइंग बदली है तो पहले सेव करें।');
 expect(screen.getByRole('button',{name:'पेज दोबारा लोड करें'})).toBeTruthy();
});

it('choosing the photo again after a failure keeps Try again working',async()=>{
 const loadView=vi.fn<()=>Promise<View>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(Stand);
 render(<RoomPhotoPanel locale="en" openSessions={noSessions} loadView={loadView} checkOutdated={()=>Promise.resolve(false)}/>);
 choose();
 await screen.findByRole('button',{name:'Try again'});
 choose();
 // Choosing again keeps the failure on screen with its button, which still downloads and opens the tool.
 fireEvent.click(screen.getByRole('button',{name:'Try again'}));
 expect((await screen.findByTestId('tool')).textContent).toBe('room.jpg');
});
