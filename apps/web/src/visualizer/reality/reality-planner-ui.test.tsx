// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {RealityPlanner} from './RealityPlanner';
import type {DesignChoice} from './RealityPlanner';
import type {LayerChange} from '../layers';

// D109 Claude-authored UI checks of the planner without AI (D109-9: only a message that AI is needed; the change
// list, areas and progress still work) and in Hindi. No network: `ai` is null and nothing is sent.
afterEach(cleanup);
const paint:LayerChange={target:'wall',kind:'paint',material:'m_paint_blue',colour:'#bcd7ea',label:'Sky blue',ai:false};
const designs:DesignChoice[]=[{id:'o1',label:'Option A',url:'blob:design',changes:[paint]}];
const planner=(locale:'en'|'hi'='en',onSave=vi.fn())=>render(<RealityPlanner locale={locale} beforeUrl="blob:before" designs={designs} initial={null} ai={null}
 withAccess={()=>{throw new Error('no AI access without AI');}} beforeJpeg={async()=>new Blob()} designJpeg={async()=>new Blob()} inspirationJpeg={async()=>new Uint8Array(1)}
 onSave={onSave} saveNote={null} onClose={()=>undefined}/>);

it('without AI: the design step and the guide step say AI is needed and offer no AI button; the rest works',()=>{
 const onSave=vi.fn();planner('en',onSave);
 expect(screen.getByTestId('dr-ai-missing').textContent).toBe('This part needs AI. AI is not available in this app yet; everything else works without it.');
 expect(screen.queryByRole('button',{name:'Find changes with AI'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'What needs to change?'}));
 expect(screen.getAllByTestId('dr-change')).toHaveLength(1);
 expect(screen.getByTestId('dr-change').textContent).toContain('Paint · A wall');
 fireEvent.click(screen.getByRole('button',{name:'Step-by-step guide'}));
 expect(screen.getByTestId('dr-ai-missing')).toBeTruthy();
 expect(screen.queryByRole('button',{name:'Make my guide with AI'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Progress'}));
 // Without a guide: measure, materials, protect, the paint change, the final check.
 expect(screen.getByTestId('dr-progress').textContent).toBe('0 of 5 done (0%)');
 fireEvent.click(screen.getByRole('checkbox',{name:'Paint · A wall done'}));
 expect(screen.getByTestId('dr-progress').textContent).toBe('1 of 5 done (20%)');
 expect(onSave).toHaveBeenCalled();
 expect(onSave.mock.lastCall![0].ticks).toEqual({'c:v1':true});
});

it('Hindi: every planner screen speaks Hindi',()=>{
 planner('hi');
 expect(screen.getByRole('heading',{name:'आपका डिज़ाइन'})).toBeTruthy();
 expect(screen.getByTestId('dr-ai-missing').textContent).toContain('इस हिस्से के लिए AI चाहिए।');
 fireEvent.click(screen.getByRole('button',{name:'नाप और जाँच'}));
 expect(screen.getByRole('group',{name:'कमरे का नाप'})).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'बजट विकल्प'}));
 expect(screen.getByText('कोई दाम नहीं दिखाए गए: दाम शहर और दुकान से बदलते हैं। अभी के रेट स्थानीय दुकानों से पूछें।')).toBeTruthy();
});
