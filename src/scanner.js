// Community subset of the author's order-scanner. Serialized by chrome.scripting.
export async function scanCompletedOrders() {
  try {
    const market={'shopee.vn':'VND','shopee.co.id':'IDR','shopee.co.th':'THB','shopee.ph':'PHP','shopee.com.my':'MYR','shopee.sg':'SGD','shopee.tw':'TWD','shopee.com.br':'BRL'};
    const host=location.hostname.replace(/^www\./,'');
    if(!Object.hasOwn(market,host))throw new Error('Open a supported Shopee website first.');
    const rows=new Map(),offsets=new Set();
    let offset=0;
    for(let page=0;page<250;page++){
      if(offsets.has(offset))throw new Error('Repeated page. Scan stopped.');
      offsets.add(offset);
      const endpoint=new URL('/api/v4/order/get_order_list',location.origin);
      endpoint.search=new URLSearchParams({_oft:'0',limit:'20',list_type:'3',offset:String(offset)});
      const response=await fetch(endpoint,{credentials:'same-origin',signal:AbortSignal.timeout(30000)});
      if(!response.ok)throw new Error('Shopee returned HTTP '+response.status+'. Check sign-in or verification on Shopee.');
      const payload=await response.json();
      if(payload.error||!Array.isArray(payload.data?.details_list))throw new Error('Unexpected order response. Check sign-in or API compatibility.');
      const list=payload.data.details_list;
      for(const detail of list){
        const card=detail.info_card;
        if(!card||card.order_id==null)throw new Error('Order schema changed: missing order ID.');
        const items=(card.order_list_cards||[]).flatMap(c=>(c.product_info?.item_groups||[]).flatMap(g=>(g.items||[]).map(i=>({qty:Number(i.amount??1),price:Number(i.order_price??i.item_price??0),original:Number(i.price_before_discount??i.item_price??i.order_price??0),refunded:i.status===3}))));
        rows.set(String(card.order_id),{total:Number(card.final_total??card.subtotal??0),timestamp:Number(detail.shipping?.tracking_info?.ctime??0),items});
      }
      try{chrome.runtime.sendMessage({kind:'scan-progress',count:rows.size}).catch(()=>{});}catch{}
      const next=payload.data.next_offset;
      if(!list.length||(typeof next==='number'&&next<0)||(next==null&&list.length<20))return {host,currency:market[host],orders:[...rows.values()]};
      offset=typeof next==='number'?next:offset+20;
      await new Promise(resolve=>setTimeout(resolve,500));
    }
    throw new Error('Scan limit reached; incomplete totals were not displayed.');
  } catch(error){return {error:error.message||'Scan failed.'};}
}
