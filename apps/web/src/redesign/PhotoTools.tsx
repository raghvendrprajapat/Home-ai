import {useRef,useState} from 'react';
import type {PointerEvent} from 'react';
import {message} from '../i18n/messages';
import type {Locale,MessageKey} from '../i18n/messages';
import {aiSize} from '../visualizer/ai-prep';
import type {Pixels} from '../visualizer/photo-prep';
import {MIN_SHORT_EDGE} from './catalogue';

/**
 * D100 photo intake (MASTER §3.2 "optional crop/rotate"): quarter turns and a rectangular crop of the decoded photo,
 * done on the device before the first design. Pure functions on RGBA pixels; the crop screen only picks the rectangle.
 */
export type Rect=Readonly<{x0:number;y0:number;x1:number;y1:number}>;
/** A quarter turn: 1 = clockwise (right), -1 = anticlockwise (left). Width and height swap. */
export function rotatePixels(p:Pixels,turn:1|-1):Pixels{
 const {width:w,height:h,data}=p,out=new Uint8ClampedArray(data.length);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  // Clockwise: (x, y) → (h − 1 − y, x). Anticlockwise: (x, y) → (y, w − 1 − x). The new width is h.
  const nx=turn===1?h-1-y:y,ny=turn===1?x:w-1-x,from=(y*w+x)*4,to=(ny*h+nx)*4;
  out[to]=data[from]!;out[to+1]=data[from+1]!;out[to+2]=data[from+2]!;out[to+3]=data[from+3]!;
 }
 return {width:h,height:w,data:out};
}
/** Whole pixels inside the photo, x0 < x1 and y0 < y1, or null when the rectangle is empty. */
export function cleanRect(r:Rect,width:number,height:number):Rect|null{
 const x0=Math.max(0,Math.round(Math.min(r.x0,r.x1))),x1=Math.min(width,Math.round(Math.max(r.x0,r.x1)));
 const y0=Math.max(0,Math.round(Math.min(r.y0,r.y1))),y1=Math.min(height,Math.round(Math.max(r.y0,r.y1)));
 return x1>x0&&y1>y0?{x0,y0,x1,y1}:null;
}
/** A kept part must still follow the photo rules: short side ≥ 512 px and a shape the AI accepts (≤ 3 : 1). */
export const cropFits=(r:Rect)=>Math.min(r.x1-r.x0,r.y1-r.y0)>=MIN_SHORT_EDGE&&!!aiSize(r.x1-r.x0,r.y1-r.y0);
export function cropPixels(p:Pixels,r:Rect):Pixels{
 const w=r.x1-r.x0,h=r.y1-r.y0,out=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)out.set(p.data.subarray(((r.y0+y)*p.width+r.x0)*4,((r.y0+y)*p.width+r.x1)*4),y*w*4);
 return {width:w,height:h,data:out};
}

/** Drag over the photo to choose the part to keep; "Use this part" only when that part follows the photo rules. */
export function PhotoCrop({locale,url,width,height,onUse,onCancel}:{locale:Locale;url:string;width:number;height:number;onUse(r:Rect):void;onCancel():void}){
 const t=(key:MessageKey)=>message(locale,key as 'brandName'); // plain keys only
 const [rect,setRect]=useState<Rect|null>(null),from=useRef<{id:number;x:number;y:number}|null>(null);
 const at=(event:PointerEvent<HTMLElement>)=>{
  const r=event.currentTarget.getBoundingClientRect();
  return {x:Math.max(0,Math.min(width,(event.clientX-r.left)/(r.width||width)*width)),y:Math.max(0,Math.min(height,(event.clientY-r.top)/(r.height||height)*height))};
 };
 const down=(event:PointerEvent<HTMLElement>)=>{
  if(from.current)return;event.preventDefault();try{event.currentTarget.setPointerCapture(event.pointerId);}catch{/* synthetic pointer */}
  const p=at(event);from.current={id:event.pointerId,...p};setRect(null);
 };
 const move=(event:PointerEvent<HTMLElement>)=>{const f=from.current;if(!f||f.id!==event.pointerId)return;const p=at(event);setRect(cleanRect({x0:f.x,y0:f.y,x1:p.x,y1:p.y},width,height));};
 const up=(event:PointerEvent<HTMLElement>)=>{if(from.current?.id===event.pointerId){move(event);from.current=null;}};
 const fits=rect?cropFits(rect):false,pct=(v:number,of:number)=>`${(v/of)*100}%`;
 return <div className="design-crop" role="group" aria-label={t('designCrop')} data-testid="design-crop">
  <p className="design-help">{t('designCropHint')}</p>
  <div className="design-frame design-crop-frame" style={{aspectRatio:`${width/height}`,width:`min(100%, calc(60dvh * ${(width/height).toFixed(4)}))`}}
   onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={()=>{from.current=null;}} data-testid="design-crop-area">
   <img className="viz-canvas design-fill" src={url} alt={t('designPhotoAlt')} draggable={false}/>
   {rect&&<span className={fits?'design-crop-box':'design-crop-box design-crop-bad'} aria-hidden="true" style={{left:pct(rect.x0,width),top:pct(rect.y0,height),width:pct(rect.x1-rect.x0,width),height:pct(rect.y1-rect.y0,height)}}/>}
  </div>
  <p className={rect&&!fits?'design-problem':'design-help'} role="status" data-testid="design-crop-note">
   {rect?fits?message(locale,'designCropSize',{w:rect.x1-rect.x0,h:rect.y1-rect.y0}):t('designCropSmall'):t('designCropNone')}
  </p>
  <div className="design-actions">
   <button type="button" className="primary-button" disabled={!fits} onClick={()=>{if(rect&&fits)onUse(rect);}}>{t('designCropUse')}</button>
   <button type="button" className="design-secondary" onClick={onCancel}>{t('designCancel')}</button>
  </div>
 </div>;
}
