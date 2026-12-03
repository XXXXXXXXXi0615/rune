import { afterEach,expect,it,vi } from 'vitest';
import { Blob as NodeBlob } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { validateMomentImageContent } from './imageIntegrity';
const blob=(data:Uint8Array,type:string)=>new NodeBlob([data],{type}) as unknown as Blob;
afterEach(()=>vi.unstubAllGlobals());
it.each([['png','image/png'],['jpg','image/jpeg'],['webp','image/webp']])('recognizes genuine %s bytes and releases the validation bitmap',async(ext,type)=>{
 const close=vi.fn();vi.stubGlobal('createImageBitmap',vi.fn(async()=>({width:256,height:256,close})));
 expect(await validateMomentImageContent(blob(readFileSync(`e2e/fixtures/moments-integrity/orb.${ext}`),type))).toEqual({width:256,height:256});expect(close).toHaveBeenCalledOnce();
});
it('does not accept HEIC bytes labeled PNG and never attempts preview decode',async()=>{
 const decode=vi.fn();vi.stubGlobal('createImageBitmap',decode);
 await expect(validateMomentImageContent(blob(new Uint8Array([0,0,0,32,102,116,121,112,104,101,105,99]),'image/png'))).rejects.toThrow('圖片內容不是有效');expect(decode).not.toHaveBeenCalled();
});
it('signature alone is insufficient when decoding fails',async()=>{
 vi.stubGlobal('createImageBitmap',vi.fn(async()=>{throw Error('decode failed');}));await expect(validateMomentImageContent(blob(readFileSync('e2e/fixtures/moments-integrity/orb.png'),'image/png'))).rejects.toThrow('圖片無法解碼');
});
