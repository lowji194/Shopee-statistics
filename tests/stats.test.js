import test from 'node:test';
import assert from 'node:assert/strict';
import {computeStats} from '../src/stats.js';
test('empty history',()=>assert.deepEqual(computeStats([]),{totalSpent:0,orderCount:0,totalItems:0,totalSaved:0,monthly:[]}));
test('quantity, discounts and refunds',()=>{const data=computeStats([{total:15000000,timestamp:1704067200,items:[{qty:2,price:10000000,original:12000000,refunded:false},{qty:1,price:10000000,original:10000000,refunded:true}]},{total:10000000,items:[{qty:1,price:10000000,original:10000000,refunded:true}]}]);assert.equal(data.totalSpent,100);assert.equal(data.orderCount,1);assert.equal(data.totalItems,2);assert.equal(data.totalSaved,140);assert.equal(data.monthly.length,1);});
