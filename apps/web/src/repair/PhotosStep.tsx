import {useRef,useState} from 'react';
import type {ChangeEvent} from 'react';
import {message} from '../i18n/messages';
import type {Locale,MessageKey} from '../i18n/messages';
import {MAX_PHOTOS} from './photos';
import type {PhotoProblem} from './photos';
import {PhotoError,preparePhotoFile} from './photo-pipeline';
import type {PreparedPhoto} from './photo-pipeline';

/** Frees the picture memory of photos that are no longer shown. */
export const releasePhotos=(photos:readonly PreparedPhoto[])=>{for(const p of photos)URL.revokeObjectURL(p.url);};
const errorKey:Record<PhotoProblem,MessageKey>={type:'repairPhotoErrType',size:'repairPhotoErrSize',small:'repairPhotoErrSmall',wide:'repairPhotoErrWide',decode:'repairPhotoErrDecode'};
type Failure=Readonly<{id:number;name:string;problem:PhotoProblem}>;

/**
 * D101 HR07 (R4): the Photos step. "Take photo" opens the camera, "Choose photos" the gallery (several at once). Every photo
 * is prepared on the device (`preparePhotoFile`); a photo that fails shows its own message and the others stay. At most 3
 * photos are kept. The prepared photos belong to the parent (`photos`); nothing is sent anywhere from this step.
 */
export function PhotosStep({locale,photos,onChange,prepare=preparePhotoFile}:{locale:Locale;photos:readonly PreparedPhoto[];onChange(photos:readonly PreparedPhoto[]):void;prepare?:(file:File)=>Promise<PreparedPhoto>}){
 const t=(key:MessageKey)=>message(locale,key as 'brandName'); // plain keys only
 const camera=useRef<HTMLInputElement>(null),gallery=useRef<HTMLInputElement>(null),latest=useRef<readonly PreparedPhoto[]>(photos);latest.current=photos;
 const [busy,setBusy]=useState(false),[failures,setFailures]=useState<readonly Failure[]>([]),[tooMany,setTooMany]=useState(false),failureId=useRef(0);
 const set=(next:readonly PreparedPhoto[])=>{latest.current=next;onChange(next);};
 const add=async(event:ChangeEvent<HTMLInputElement>)=>{
  const input=event.currentTarget,files=Array.from(input.files??[]);input.value=''; // a cancelled picker leaves everything as it was; the same file can be chosen again
  if(!files.length||busy)return;
  const room=Math.max(0,MAX_PHOTOS-latest.current.length),chosen=files.slice(0,room);
  setTooMany(files.length>room);setFailures([]);setBusy(true);
  try{
   for(const file of chosen){
    try{set([...latest.current,await prepare(file)]);}
    catch(error){const problem=error instanceof PhotoError?error.problem:'decode';setFailures(old=>[...old,{id:failureId.current++,name:file.name,problem}]);}
   }
  }finally{setBusy(false);}
 };
 const remove=(index:number)=>{const gone=latest.current[index];if(gone)URL.revokeObjectURL(gone.url);set(latest.current.filter((_,i)=>i!==index));};
 const move=(index:number,by:-1|1)=>{
  const list=[...latest.current],other=index+by;if(other<0||other>=list.length)return;
  [list[index],list[other]]=[list[other]!,list[index]!];set(list);
 };
 const full=photos.length>=MAX_PHOTOS;
 return <section className="repair-photos" aria-labelledby="repair-photos-title" data-testid="repair-photos">
  <h2 id="repair-photos-title">{t('repairPhotosTitle')}</h2>
  <p className="design-help">{t('repairPhotosHelp')}</p>
  <div className="repair-photo-actions">
   <button type="button" className="primary-button" disabled={busy||full} onClick={()=>camera.current?.click()} data-testid="repair-photo-camera-button">{t('repairPhotoCamera')}</button>
   <button type="button" className="design-secondary" disabled={busy||full} onClick={()=>gallery.current?.click()} data-testid="repair-photo-choose-button">{t('repairPhotoChoose')}</button>
   <input ref={camera} type="file" accept="image/*" capture="environment" hidden tabIndex={-1} onChange={event=>void add(event)} data-testid="repair-photo-camera"/>
   <input ref={gallery} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple hidden tabIndex={-1} onChange={event=>void add(event)} data-testid="repair-photo-choose"/>
  </div>
  <p className="design-help" role="status" aria-live="polite" data-testid="repair-photo-count">{busy?t('repairPhotoBusy'):photos.length?message(locale,'repairPhotoCount',{n:photos.length}):t('repairPhotoNone')}</p>
  {tooMany&&<p className="design-problem" role="alert" data-testid="repair-photo-too-many">{t('repairPhotoTooMany')}</p>}
  {failures.length>0&&<ul className="repair-photo-errors" role="alert" data-testid="repair-photo-errors">
   {failures.map(f=><li key={f.id} className="design-problem"><strong>{f.name}</strong> {t(errorKey[f.problem])}</li>)}
  </ul>}
  {photos.length>0&&<ul className="repair-photo-tray" aria-label={t('repairPhotoListLabel')}>
   {photos.map((photo,index)=>{
    const n=index+1,same=photos.some(other=>other!==photo&&other.hash===photo.hash);
    return <li key={photo.id} className="repair-photo" data-testid="repair-photo-thumb">
     <img src={photo.url} alt={message(locale,'repairPhotoAlt',{n})} width={photo.width} height={photo.height}/>
     <div className="repair-photo-buttons">
      <button type="button" className="design-secondary" disabled={index===0} aria-label={message(locale,'repairPhotoEarlier',{n})} onClick={()=>move(index,-1)}>←</button>
      <button type="button" className="design-secondary" disabled={index===photos.length-1} aria-label={message(locale,'repairPhotoLater',{n})} onClick={()=>move(index,1)}>→</button>
      <button type="button" className="design-secondary" aria-label={message(locale,'repairPhotoRemove',{n})} onClick={()=>remove(index)}>✕</button>
     </div>
     {(photo.hints.length>0||same)&&<ul className="repair-photo-hints">
      {photo.hints.includes('blurry')&&<li>{t('repairHintBlur')}</li>}
      {photo.hints.includes('dark')&&<li>{t('repairHintDark')}</li>}
      {same&&<li>{t('repairHintSame')}</li>}
     </ul>}
    </li>;
   })}
  </ul>}
  <p className="start-note">{t('repairPhotoNote')}</p>
 </section>;
}
