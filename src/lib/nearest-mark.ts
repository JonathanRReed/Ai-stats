export type Mark={id:string;x:number;y:number};
export type MarkLine={/** Consecutive points of one line, in pixels. */points:Mark[]};
const toSegment=(x:number,y:number,a:Mark,b:Mark)=>{
 const dx=b.x-a.x,dy=b.y-a.y,length=dx*dx+dy*dy;
 const along=length?Math.min(1,Math.max(0,((x-a.x)*dx+(y-a.y)*dy)/length)):0;
 return {distance:Math.hypot(x-a.x-along*dx,y-a.y-along*dy),nearer:along<.5?a:b};
};
/**
 * What the pointer means: the closest point within reach, else the nearer end of a line it is touching.
 * Points win over lines, so a crowded corner always answers with the mark closest to the pointer.
 */
export function nearestMark(x:number,y:number,points:readonly Mark[],lines:readonly MarkLine[],reach=22,lineReach=7):string|null{
 let best:string|null=null,distance=reach;
 for(const point of points){const gap=Math.hypot(point.x-x,point.y-y);if(gap<=distance){best=point.id;distance=gap;}}
 if(best)return best;
 distance=lineReach;
 for(const line of lines)for(let index=1;index<line.points.length;index++){
  const hit=toSegment(x,y,line.points[index-1],line.points[index]);
  if(hit.distance<=distance){best=hit.nearer.id;distance=hit.distance;}
 }
 return best;
}
