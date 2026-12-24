/** Orders Artificial Analysis index versions as versions: 5.10 is newer than 5.9. */
export function compareIndexVersions(left:string,right:string):number{
  const a=left.split('.').map(Number);
  const b=right.split('.').map(Number);
  for(let i=0;i<Math.max(a.length,b.length);i+=1){
    const difference=(a[i]??0)-(b[i]??0);
    if(difference)return difference;
  }
  return left.localeCompare(right);
}
