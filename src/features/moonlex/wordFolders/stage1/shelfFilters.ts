import type {VocabularyEntry} from '@/features/moonlex/types';
import type {Folder} from '../types';
export type ShelfDifficulty='all'|1|2|3|4|5;
/** Page-only filters. Persisted language/library/practice settings are intentionally not inputs. */
export function filterShelfEntries(entries:readonly VocabularyEntry[],query:string,difficulty:ShelfDifficulty):VocabularyEntry[]{const q=query.trim().toLocaleLowerCase();return entries.filter(entry=>(difficulty==='all'||entry.difficulty===difficulty)&&(!q||[entry.term,entry.reading??'',entry.phonetic??'',...entry.meanings].some(value=>value.toLocaleLowerCase().includes(q))));}
/** Derive the six canonical memberships first, THEN filter each. Search cannot invent a new today assignment. */
export function filterFolderMemberships(folders:readonly Folder[],visibleEntries:readonly VocabularyEntry[]):Folder[]{const ids=new Set(visibleEntries.map(entry=>entry.id));return folders.map(folder=>({...folder,words:folder.words.filter(word=>ids.has(word.id))}));}
