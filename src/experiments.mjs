export function searchSteps(array,target){
  let lo=0,hi=array.length-1
  const steps=[]
  while(lo<=hi){
    const mid=Math.floor((lo+hi)/2),value=array[mid]
    steps.push({lo,hi,mid,value})
    if(value===target)break
    if(value<target)lo=mid+1
    else hi=mid-1
  }
  return steps
}
export const period=(length,g)=>2*Math.PI*Math.sqrt(length/g)
