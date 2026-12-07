// @vitest-environment jsdom
import {expect,it} from 'vitest';
import {toBlob} from './result-export';

// D100 Claude-authored checks for the synchronous canvas encoder. The canvas is a stand-in that returns a fixed data URL.
const canvas=(url:string)=>({toDataURL:(type:string,quality?:number)=>{calls.push([type,quality]);return url;}}) as unknown as HTMLCanvasElement;
let calls:Array<[string,number|undefined]>=[];
const text=async(b:Blob)=>new TextDecoder().decode(new Uint8Array(await b.arrayBuffer()));

it('turns the data URL into a Blob of exactly its bytes and type, passing the quality on',async()=>{
 calls=[];
 // "SGVsbG8=" is base64 for the five bytes "Hello".
 const blob=await toBlob(canvas('data:image/jpeg;base64,SGVsbG8='),'image/jpeg',.9);
 expect(calls).toEqual([['image/jpeg',.9]]);
 expect([blob.type,blob.size]).toEqual(['image/jpeg',5]);
 expect(await text(blob)).toBe('Hello');
});
it('refuses a picture in another format than asked (a browser that cannot write it gives PNG) and an empty one',async()=>{
 await expect(toBlob(canvas('data:image/png;base64,SGVsbG8='),'image/webp')).rejects.toThrow('image-encode');
 await expect(toBlob(canvas('data:,'),'image/jpeg')).rejects.toThrow('image-encode');
 await expect(toBlob(canvas('data:image/png;base64,'),'image/png')).rejects.toThrow('image-encode');
});
