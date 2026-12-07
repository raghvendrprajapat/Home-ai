import {useCallback,useLayoutEffect,useRef,useState} from 'react';
import type {CSSProperties,PointerEvent} from 'react';
import {message} from '../i18n/messages';
import type {Locale,MessageKey} from '../i18n/messages';
import type {Point,Quad} from '../visualizer/homography';
import {strokeSegment} from '../visualizer/mask';
import type {DirtyRect,MaskHistory} from '../visualizer/mask';
import {pick,STYLES} from './catalogue';
import {DECLUTTER,DENSITY,EDIT_TOOLS,FINISHES,ITEMS,LIGHTING,MATERIALS,MAX_BRUSH,MAX_ITEM_TEXT,MAX_REFINE,MAX_REMOVE_COVER,MIN_BRUSH,MIN_COVER,MIN_TEXT} from './edit-catalogue';
import type {EditAction} from './edit-catalogue';
import type {EditRequest} from './redesign-client';

/**
 * D98 AI Redesign editing (MASTER §3.4): the marking canvas and the options of each tool. The mask is one byte per
 * pixel of the picture (MaskHistory from Room photo), drawn at 50 % over the version being edited. One finger draws;
 * when a second finger touches, the stroke in progress is dropped (pinch-zoom never paints).
 */
/** D99 'tap': one tap asks SAM 2 (fal.ai, through /api/room-ai/segment) for the surface there; it is added to the mark. */
export type PaintTool='brush'|'box'|'erase'|'tap';
/** Share of the picture that is marked (a pixel counts from half strength). */
export function coverage(mask:Uint8Array):number{let n=0;for(let i=0;i<mask.length;i++)if(mask[i]!>=128)n++;return mask.length?n/mask.length:0;}
const OVERLAY=[233,84,32] as const;
export function MaskPainter({imageUrl,alt,width,height,history,tool,size,frame,onChange,onTap}:{imageUrl:string;alt:string;width:number;height:number;history:MaskHistory;tool:PaintTool;size:number;frame:CSSProperties;onChange():void;onTap?:((point:Point)=>void)|undefined}){
 const canvas=useRef<HTMLCanvasElement>(null),pointers=useRef(new Set<number>());
 const stroke=useRef<{id:number;kind:'brush'|'erase';points:Point[]}|null>(null),box=useRef<{id:number;from:Point}|null>(null),tap=useRef<{id:number;at:Point;client:Point}|null>(null);
 const [preview,setPreview]=useState<DirtyRect|null>(null);
 const draw=useCallback((rect?:DirtyRect)=>{
  const c=canvas.current,ctx=c?.getContext('2d');if(!c||!ctx)return;
  const r=rect??{x0:0,y0:0,x1:width,y1:height},w=r.x1-r.x0,h=r.y1-r.y0;if(w<1||h<1)return;
  const image=ctx.createImageData(w,h),m=history.mask;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const v=m[(r.y0+y)*width+r.x0+x]!,o=(y*w+x)*4;if(v){image.data[o]=OVERLAY[0];image.data[o+1]=OVERLAY[1];image.data[o+2]=OVERLAY[2];image.data[o+3]=Math.round(v/2);}}
  ctx.putImageData(image,r.x0,r.y0);
 },[history,width,height]);
 useLayoutEffect(()=>{const c=canvas.current;if(c&&(c.width!==width||c.height!==height)){c.width=width;c.height=height;}draw();});
 const at=(event:PointerEvent<HTMLCanvasElement>):Point=>{
  const r=event.currentTarget.getBoundingClientRect();
  return [Math.max(0,Math.min(width,(event.clientX-r.left)/(r.width||width)*width)),Math.max(0,Math.min(height,(event.clientY-r.top)/(r.height||height)*height))];
 };
 const cancel=()=>{if(stroke.current){stroke.current=null;history.redraw();draw();}box.current=null;tap.current=null;setPreview(null);};
 const down=(event:PointerEvent<HTMLCanvasElement>)=>{
  pointers.current.add(event.pointerId);
  if(pointers.current.size>1){cancel();return;}
  event.preventDefault();try{event.currentTarget.setPointerCapture(event.pointerId);}catch{/* synthetic pointer */}
  const p=at(event);
  if(tool==='tap'){tap.current={id:event.pointerId,at:p,client:[event.clientX,event.clientY]};return;}
  if(tool==='box'){box.current={id:event.pointerId,from:p};return;}
  stroke.current={id:event.pointerId,kind:tool,points:[p]};
  draw(strokeSegment(history.mask,width,height,tool,size/2,p,p));
 };
 const move=(event:PointerEvent<HTMLCanvasElement>)=>{
  const p=at(event),b=box.current;
  if(b&&b.id===event.pointerId){setPreview({x0:Math.min(b.from[0],p[0]),y0:Math.min(b.from[1],p[1]),x1:Math.max(b.from[0],p[0]),y1:Math.max(b.from[1],p[1])});return;}
  const s=stroke.current;if(!s||s.id!==event.pointerId)return;
  const last=s.points.at(-1)!;if(Math.hypot(p[0]-last[0],p[1]-last[1])<1)return;
  s.points.push(p);draw(strokeSegment(history.mask,width,height,s.kind,size/2,last,p));
 };
 const up=(event:PointerEvent<HTMLCanvasElement>)=>{
  pointers.current.delete(event.pointerId);
  const t=tap.current;
  if(t&&t.id===event.pointerId){
   // A tap, not a drag: the finger moved less than 10 screen pixels.
   tap.current=null;if(event.type==='pointerup'&&Math.hypot(event.clientX-t.client[0],event.clientY-t.client[1])<10)onTap?.(t.at);return;
  }
  const b=box.current;
  if(b&&b.id===event.pointerId){
   box.current=null;setPreview(null);const p=at(event);
   if(event.type==='pointerup'&&Math.abs(p[0]-b.from[0])>=2&&Math.abs(p[1]-b.from[1])>=2){
    const x0=Math.min(b.from[0],p[0]),x1=Math.max(b.from[0],p[0]),y0=Math.min(b.from[1],p[1]),y1=Math.max(b.from[1],p[1]),quad:Quad=[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
    draw(history.apply({kind:'quad',quad}));onChange();
   }
   return;
  }
  const s=stroke.current;if(!s||s.id!==event.pointerId)return;stroke.current=null;
  if(event.type!=='pointerup'){history.redraw();draw();return;}
  history.apply({kind:s.kind,radius:size/2,points:s.points},true);onChange();
 };
 const pct=(v:number,of:number)=>`${(v/of)*100}%`;
 return <div className="design-frame design-mask-frame" style={frame}>
  <img className="viz-canvas design-fill" src={imageUrl} alt={alt}/>
  <canvas ref={canvas} className={tool==='tap'?'design-mask design-mask-tap':'design-mask'} data-testid="design-mask" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}/>
  {preview&&<span className="design-box-preview" aria-hidden="true" style={{left:pct(preview.x0,width),top:pct(preview.y0,height),width:pct(preview.x1-preview.x0,width),height:pct(preview.y1-preview.y0,height)}}/>}
 </div>;
}

export interface EditDraft {
 readonly tool:EditAction;readonly item:string|null;readonly other:boolean;readonly itemText:string;readonly material:string|null;
 readonly useColour:boolean;readonly colour:string;readonly by:'colour'|'finish';readonly finish:string;readonly keepLighting:boolean;
 readonly level:string;readonly density:string;readonly lighting:string;readonly text:string;readonly refineMasked:boolean;
}
export const START_DRAFT:EditDraft={tool:'replace',item:'sofa',other:false,itemText:'',material:null,useColour:false,colour:'#7a8f6a',by:'colour',finish:'matte',keepLighting:true,level:'light',density:'standard',lighting:'golden',text:'',refineMasked:false};
/** Whether this draft sends a mask. */
export const usesMask=(d:EditDraft)=>d.tool==='refine'?d.refineMasked:EDIT_TOOLS.find(t=>t.id===d.tool)!.mask==='needed';
export type DraftProblem='designEditNeedItem'|'designEditNeedText'|'designEditNeedArea'|'designEditTooMuch';
/** The request for a draft, or what is missing first. `style` is the edited version's style (used by Furnish). */
export function draftRequest(d:EditDraft,cover:number,style:string|null):EditRequest|DraftProblem{
 if((d.tool==='replace'||d.tool==='add')&&(d.other?d.itemText.trim().length<MIN_TEXT:!d.item))return 'designEditNeedItem';
 if(d.tool==='refine'&&d.text.trim().length<MIN_TEXT)return 'designEditNeedText';
 if(usesMask(d)&&cover<MIN_COVER)return 'designEditNeedArea';
 if(d.tool==='remove'&&cover>MAX_REMOVE_COVER)return 'designEditTooMuch';
 const region=d.tool==='replace'||d.tool==='add';
 return {action:d.tool,item:region&&!d.other?d.item:null,itemText:region&&d.other?d.itemText.trim():'',material:region?d.material:null,
  colour:region&&d.useColour||d.tool==='recolour'&&d.by==='colour'?d.colour.toLowerCase():null,finish:d.tool==='recolour'&&d.by==='finish'?d.finish:null,keepLighting:d.keepLighting,
  level:d.tool==='declutter'?d.level:null,density:d.tool==='furnish'?d.density:null,lighting:d.tool==='lighting'?d.lighting:null,
  text:d.tool==='refine'?d.text.trim():'',style:d.tool==='furnish'&&style&&STYLES.some(s=>s.id===style)?style:null};
}

function Radio({name,legend,value,options,onChange,locale}:{name:string;legend:string;value:string|null;options:readonly {readonly id:string|null;readonly label:readonly [string,string]|string}[];onChange(id:string|null):void;locale:Locale}){
 return <fieldset className="design-chips"><legend className="design-legend">{legend}</legend>
  {options.map(o=><label key={o.id??'none'} className="design-chip"><input type="radio" name={name} checked={value===o.id} onChange={()=>onChange(o.id)}/><span>{typeof o.label==='string'?o.label:pick(o.label,locale)}</span></label>)}
 </fieldset>;
}
/** The options of the chosen tool. */
export function EditOptions({locale,draft,set}:{locale:Locale;draft:EditDraft;set(patch:Partial<EditDraft>):void}){
 const t=(key:MessageKey)=>message(locale,key as 'brandName'); // plain keys only
 const d=draft;
 const colour=<label className="design-colour">{t('designEditColourLabel')}<input type="color" value={d.colour} onChange={event=>set({colour:event.target.value})}/></label>;
 switch(d.tool){
  case 'replace':case 'add':return <>
   <Radio name="design-edit-item" legend={t('designEditItemLabel')} locale={locale} value={d.other?'other':d.item} onChange={id=>set(id==='other'?{other:true}:{other:false,item:id})}
    options={[...ITEMS,{id:'other',label:t('designEditItemOther')}]}/>
   {d.other&&<label className="design-note-field">{t('designEditItemText')}<input value={d.itemText} maxLength={MAX_ITEM_TEXT} onChange={event=>set({itemText:event.target.value})}/></label>}
   <Radio name="design-edit-material" legend={t('designEditMaterialLabel')} locale={locale} value={d.material} onChange={id=>set({material:id})} options={[{id:null,label:t('designAny')},...MATERIALS]}/>
   <label className="design-check"><input type="checkbox" checked={d.useColour} onChange={event=>set({useColour:event.target.checked})}/>{t('designEditUseColour')}</label>
   {d.useColour&&colour}
  </>;
  case 'recolour':return <>
   <Radio name="design-edit-by" legend={t('designEditRecolourBy')} locale={locale} value={d.by} onChange={id=>set({by:id==='finish'?'finish':'colour'})} options={[{id:'colour',label:t('designEditByColour')},{id:'finish',label:t('designEditByFinish')}]}/>
   {d.by==='colour'?colour:<Radio name="design-edit-finish" legend={t('designEditByFinish')} locale={locale} value={d.finish} onChange={id=>set({finish:id??'matte'})} options={FINISHES}/>}
   <label className="design-check"><input type="checkbox" checked={d.keepLighting} onChange={event=>set({keepLighting:event.target.checked})}/>{t('designEditKeepLight')}</label>
  </>;
  case 'declutter':return <Radio name="design-edit-level" legend={t('designEditLevelLabel')} locale={locale} value={d.level} onChange={id=>set({level:id??'light'})} options={DECLUTTER}/>;
  case 'furnish':return <Radio name="design-edit-density" legend={t('designEditDensityLabel')} locale={locale} value={d.density} onChange={id=>set({density:id??'standard'})} options={DENSITY}/>;
  case 'lighting':return <Radio name="design-edit-lighting" legend={t('designEditLightingLabel')} locale={locale} value={d.lighting} onChange={id=>set({lighting:id??'daylight'})} options={LIGHTING}/>;
  case 'refine':return <>
   <label className="design-note-field">{t('designEditRefineLabel')}<textarea rows={3} maxLength={MAX_REFINE} value={d.text} onChange={event=>set({text:event.target.value})}/></label>
   <label className="design-check"><input type="checkbox" checked={d.refineMasked} onChange={event=>set({refineMasked:event.target.checked})}/>{t('designEditRefineMasked')}</label>
  </>;
  default:return null;
 }
}
/** Brush / Box / Erase, size, Undo, Clear, Invert and the marked share. */
export function PaintBar({locale,tool,size,cover,canUndo,canTap=false,tapNote=null,onTool,onSize,onUndo,onClear,onInvert}:{locale:Locale;tool:PaintTool;size:number;cover:number;canUndo:boolean;canTap?:boolean;tapNote?:string|null;onTool(t:PaintTool):void;onSize(n:number):void;onUndo():void;onClear():void;onInvert():void}){
 const t=(key:MessageKey)=>message(locale,key as 'brandName'); // plain keys only
 return <div className="design-paint">
  <Radio name="design-paint-tool" legend={t('designEditMarkLabel')} locale={locale} value={tool} onChange={id=>onTool(id==='box'||id==='erase'||id==='tap'?id:'brush')}
   options={[...(canTap?[{id:'tap',label:t('roomAiTap')}]:[]),{id:'brush',label:t('designEditBrush')},{id:'box',label:t('designEditBox')},{id:'erase',label:t('designEditErase')}]}/>
  <p className="design-help">{tool==='tap'?t('designEditTapHint'):t('designEditMarkHint')}</p>
  {tool==='tap'&&tapNote&&<p role="status" className="design-help" data-testid="design-tap-note">{tapNote}</p>}
  {(tool==='brush'||tool==='erase')&&<label className="design-search">{t('designEditSize')}<input type="range" min={MIN_BRUSH} max={MAX_BRUSH} step={1} value={size} onChange={event=>onSize(Number(event.target.value))}/></label>}
  <div className="design-actions">
   <button type="button" className="design-secondary" disabled={!canUndo} onClick={onUndo}>{t('designEditUndo')}</button>
   <button type="button" className="design-secondary" disabled={cover===0} onClick={onClear}>{t('designEditClear')}</button>
   <button type="button" className="design-secondary" onClick={onInvert}>{t('designEditInvert')}</button>
  </div>
  <p className="design-help" data-testid="design-edit-cover">{message(locale,'designEditCover',{percent:(Math.round(cover*1000)/10).toString()})}</p>
 </div>;
}
