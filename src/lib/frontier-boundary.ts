export type BoundaryPoint={x:number;y:number};
/**
 * The Pareto line as a boundary: for every position on the horizontal axis, the best score on offer there. Between two
 * models nothing better can be bought, so the line runs flat and then steps; a slope would invent models in the gap.
 * Returns corners in the units `xPixel` and `yPixel` give, from the left edge of the plot to the right.
 */
export function frontierBoundary(points:readonly BoundaryPoint[],options:{higherXIsBetter:boolean;xPixel:(x:number)=>number;yPixel:(y:number)=>number;
 left:number;right:number;floor:number;drawable?:(x:number)=>boolean}):Array<[number,number]>{
 const {higherXIsBetter,xPixel,yPixel,left,right,floor,drawable=()=>true}=options;
 const sorted=[...points].sort((a,b)=>a.x-b.x||a.y-b.y);
 const placed=sorted.filter(point=>drawable(point.x));
 // A point off the left end of a log axis still sets the level the plot opens on.
 const before=sorted.filter(point=>!drawable(point.x));
 if(!placed.length)return [];
 const corners:Array<[number,number]>=[];
 if(higherXIsBetter){
  let level=yPixel(placed[0].y);
  corners.push([left,level]);
  placed.forEach((point,index)=>{
   const x=xPixel(point.x),next=placed[index+1];
   corners.push([x,level]);
   level=next?yPixel(next.y):floor;
   corners.push([x,level]);
  });
  return corners;
 }
 let level=before.length?yPixel(Math.max(...before.map(point=>point.y))):floor;
 if(before.length)corners.push([left,level]);
 for(const point of placed){
  const x=xPixel(point.x);
  corners.push([x,level]);
  level=yPixel(point.y);
  corners.push([x,level]);
 }
 corners.push([right,level]);
 return corners;
}
