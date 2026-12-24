export type ParetoPoint={x:number;y:number};
/**
 * The Pareto line: its points in order along the horizontal axis, for one straight join from the first to the last.
 * Which points belong is decided by `paretoFrontiers`; this only places them, in the units `xPixel` and `yPixel` give.
 * A point the axis cannot hold (a zero cost on a log scale) is left out. One place on its own is no line.
 */
export function paretoLine(points:readonly ParetoPoint[],{xPixel,yPixel,drawable=()=>true}:{xPixel:(x:number)=>number;yPixel:(y:number)=>number;
 drawable?:(x:number)=>boolean}):Array<[number,number]>{
 const placed=points.filter(point=>drawable(point.x)).sort((a,b)=>a.x-b.x||a.y-b.y)
  .filter((point,index,all)=>!index||point.x!==all[index-1].x||point.y!==all[index-1].y);
 return placed.length>1?placed.map(point=>[xPixel(point.x),yPixel(point.y)]):[];
}
