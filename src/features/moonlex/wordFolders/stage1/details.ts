import type {VocabularyEntry} from '../../types';
/** View metadata only, derived from the unchanged canonical vocabulary model. */
export interface WordDetails {notes:string;partOfSpeech?:string;source?:string;englishMeaning?:string}
export function entryDetails(entry:VocabularyEntry):WordDetails {return {notes:entry.notes??'',partOfSpeech:entry.tags.find(tag=>/^(n|v|adj|adv|prep|pron|conj|interj)\.?$/i.test(tag)),source:entry.source?.sourceId??(entry.source&&entry.source.type!=='manual'?entry.source.type:undefined)};}
