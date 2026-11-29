import {scanCompletedOrders} from './scanner.js';
import {computeStats} from './stats.js';
const $=id=>document.getElementById(id);
let tabId;
chrome.runtime.onMessage.addListener((message,sender)=>{if(message.kind==='scan-progress'&&sender.tab?.id===tabId)$('status').textContent='Scanned '+message.count+' orders…';});
$('scan').addEventListener('click',async()=>{
 $('scan').disabled=true;$('report').hidden=true;$('status').textContent='Scanning completed orders…';
 try{
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  if(!tab?.id)throw new Error('Open a Shopee tab first.');
  tabId=tab.id;
  const [result]=await chrome.scripting.executeScript({target:{tabId},func:scanCompletedOrders});
  if(result?.result?.error)throw new Error(result.result.error);
  if(!result?.result)throw new Error('Unable to scan this tab.');
  const {orders,currency}=result.result,data=computeStats(orders);
  const money=new Intl.NumberFormat('en',{style:'currency',currency});
  $('spent').textContent=money.format(data.totalSpent);$('saved').textContent=money.format(data.totalSaved);
  $('orders').textContent=data.orderCount.toLocaleString('en');$('items').textContent=data.totalItems.toLocaleString('en');
  $('monthly').replaceChildren();
  for(const [month,value] of data.monthly){const row=document.createElement('div'),left=document.createElement('span'),right=document.createElement('span');left.textContent=month;right.textContent=money.format(value);row.append(left,right);$('monthly').append(row);}
  if(!data.monthly.length)$('monthly').textContent='No dated orders found.';
  $('status').textContent='Scan completed.';$('report').hidden=false;
 }catch(error){$('status').textContent=error?.message||'Scan failed.';}finally{$('scan').disabled=false;tabId=undefined;}
});
$('clear').addEventListener('click',()=>{$('report').hidden=true;$('monthly').replaceChildren();for(const id of ['spent','saved','orders','items'])$(id).textContent='';$('status').textContent='Report cleared.';});
