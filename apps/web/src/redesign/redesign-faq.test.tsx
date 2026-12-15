// @vitest-environment jsdom
import {afterEach,expect,it} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {message} from '../i18n/messages';
import {MAX_PHOTO_MB,MIN_SHORT_EDGE,STRICTNESS} from './catalogue';
import {MAX_PROJECTS,UNDO_MS} from './design-projects';
import {MAX_COUNT} from './RedesignPage';
import {FAQ,RedesignFaq} from './RedesignFaq';

// Batch 4 Claude-authored builder checks for the AI Redesign questions and answers (D104).
afterEach(cleanup);

it('eight questions, each opens to its answer',()=>{
 render(<RedesignFaq locale="en"/>);
 expect(screen.getByRole('heading',{name:'Questions and answers'})).toBeTruthy();
 const items=screen.getByTestId('design-faq').querySelectorAll('details');
 expect(items).toHaveLength(8);
 expect([...items].map(d=>d.querySelector('summary')!.textContent)).toEqual(['Does it cost money?','What is sent, and to whom?','Where are my designs kept?','Why did the room change more than I wanted?','Which photos work best?','How do I delete a design?','Is the picture an exact plan?','Does my Good / Not good answer go anywhere?']);
 expect(items[0]!.open).toBe(false);
 fireEvent.click(screen.getByText('Does it cost money?'));
 expect(items[0]!.open).toBe(true);
});
it('every question and answer is filled in English and in Hindi',()=>{
 for(const [q,a] of FAQ)for(const locale of ['en','hi'] as const){
  expect(message(locale,q as 'brandName').trim().length).toBeGreaterThan(3);
  expect(message(locale,a as 'brandName').trim().length).toBeGreaterThan(20);
 }
 render(<RedesignFaq locale="hi"/>);
 expect(screen.getByRole('heading',{name:'सवाल और जवाब'})).toBeTruthy();
});
it('the answers match the app\'s real limits, so they cannot silently go wrong',()=>{
 const en=(key:string)=>message('en',key as 'brandName'),hi=(key:string)=>message('hi',key as 'brandName');
 expect(en('designFaqPhotoA')).toContain(`up to ${MAX_PHOTO_MB} MB`);expect(en('designFaqPhotoA')).toContain(`at least ${MIN_SHORT_EDGE} pixels`);
 expect(hi('designFaqPhotoA')).toContain(`${MAX_PHOTO_MB} MB`);expect(hi('designFaqPhotoA')).toContain(`${MIN_SHORT_EDGE} पिक्सल`);
 expect(en('designFaqKeptA')).toContain(`up to ${MAX_PROJECTS} designs`);expect(hi('designFaqKeptA')).toContain(`${MAX_PROJECTS} डिज़ाइन`);
 expect(en('designFaqDeleteA')).toContain(`For ${UNDO_MS/1000} seconds`);expect(hi('designFaqDeleteA')).toContain(`${UNDO_MS/1000} सेकंड`);
 expect(en('designFaqCostA')).toContain(`2 to ${MAX_COUNT} pictures`);expect(hi('designFaqCostA')).toContain(`2 से ${MAX_COUNT} तस्वीरें`);
 // the button names quoted in answers are the real ones
 for(const key of ['designMake','designMyDesigns','designDeleteYes','designVersionDelete','roomAiTap'] as const)expect(`${en('designFaqSentA')} ${en('designFaqDeleteA')}`.includes(en(key))||key==='designMake'&&en('designFaqSentA').includes('Make design')).toBe(true);
 const strict=STRICTNESS.find(s=>s.id==='strict')!.label;
 expect(en('designFaqChangedA')).toContain(`choose ${strict[0]}`);expect(hi('designFaqChangedA')).toContain(strict[1]);
 expect(en('designFaqChangedA')).toContain(en('designStepChange'));expect(hi('designFaqChangedA')).toContain(hi('designStepChange'));
 expect(en('designFaqExactA')).toContain(en('designIdeaNote'));expect(hi('designFaqExactA')).toContain(hi('designIdeaNote'));
});
