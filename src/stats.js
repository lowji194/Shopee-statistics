// Core spending calculation adapted from the author's statistics module.
const PRICE_UNIT=100000;
export function computeStats(orders){
  let totalSpent=0,totalBeforeDiscount=0,orderCount=0,totalItems=0;
  const monthly=new Map();
  for(const order of orders){
    const items=order.items||[],active=items.filter(i=>!i.refunded);
    if(items.length&&!active.length)continue;
    const line=i=>i.price*i.qty;
    const gross=items.reduce((n,i)=>n+line(i),0),net=order.total/PRICE_UNIT;
    const activeNet=gross>0?net*active.reduce((n,i)=>n+line(i),0)/gross:net;
    orderCount++;totalSpent+=activeNet;
    for(const item of active){totalItems+=item.qty;totalBeforeDiscount+=item.original*item.qty/PRICE_UNIT;}
    if(order.timestamp>0){const date=new Date(order.timestamp*1000);if(!Number.isNaN(date.getTime())){const key=date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0');monthly.set(key,(monthly.get(key)||0)+activeNet);}}
  }
  return {totalSpent,orderCount,totalItems,totalSaved:Math.max(0,totalBeforeDiscount-totalSpent),monthly:[...monthly].sort(([a],[b])=>a.localeCompare(b))};
}
