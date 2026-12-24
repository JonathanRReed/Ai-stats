import {useEffect,useState} from 'react';
import {lightFamily,watchFamilyRows} from './family-link';
/** Joins a chart to every list on the page: lights the rows of `shown`, and returns the family whose row is pointed at. */
export function useFamilyLink(shown:string|null):string|null{
 const [linked,setLinked]=useState<string|null>(null);
 useEffect(()=>watchFamilyRows(setLinked),[]);
 useEffect(()=>{lightFamily(shown??linked);},[shown,linked]);
 useEffect(()=>()=>lightFamily(null),[]);
 return linked;
}
