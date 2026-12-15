// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {ResultFeedback} from './ResultFeedback';

// Batch 4 Claude-authored builder checks for the 👍/👎 controls (the store is tested in result-feedback.test.ts).
afterEach(cleanup);

it('nothing chosen: two buttons, not pressed, no reasons, and the "only on this phone" note',()=>{
 const change=vi.fn();render(<ResultFeedback locale="en" feedback={null} onChange={change}/>);
 expect(screen.getByRole('button',{name:'Good'}).getAttribute('aria-pressed')).toBe('false');
 expect(screen.getByRole('button',{name:'Not good'}).getAttribute('aria-pressed')).toBe('false');
 expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
 expect(screen.getByText('Your answer is kept only on this phone. Nothing is sent.')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Good'}));expect(change).toHaveBeenLastCalledWith({vote:'up',reasons:[]});
 fireEvent.click(screen.getByRole('button',{name:'Not good'}));expect(change).toHaveBeenLastCalledWith({vote:'down',reasons:[]});
});
it('👎 shows the five reasons; ticking adds, unticking removes; tapping 👎 again clears it',()=>{
 const change=vi.fn();render(<ResultFeedback locale="en" feedback={{vote:'down',reasons:['style'],at:1}} onChange={change}/>);
 expect(screen.getAllByRole('checkbox').map(c=>c.closest('label')!.textContent)).toEqual(['The room layout changed','Looks unreal','Wrong style','Visible mistakes (marks, broken things)','Something else']);
 fireEvent.click(screen.getByRole('checkbox',{name:'Looks unreal'}));expect(change).toHaveBeenLastCalledWith({vote:'down',reasons:['style','unrealistic']});
 fireEvent.click(screen.getByRole('checkbox',{name:'Wrong style'}));expect(change).toHaveBeenLastCalledWith({vote:'down',reasons:[]});
 fireEvent.click(screen.getByRole('button',{name:'Not good'}));expect(change).toHaveBeenLastCalledWith(null);
});
it('disabled while busy, and Hindi texts',()=>{
 render(<ResultFeedback locale="hi" feedback={{vote:'up',reasons:[],at:1}} disabled onChange={()=>{}}/>);
 expect((screen.getByRole('button',{name:'अच्छा'}) as HTMLButtonElement).disabled).toBe(true);
 expect(screen.getByRole('button',{name:'अच्छा'}).getAttribute('aria-pressed')).toBe('true');
 expect(screen.getByText('क्या यह डिज़ाइन काम का है?')).toBeTruthy();
});
